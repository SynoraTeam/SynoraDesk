package main

import (
	"context"
	"fmt"
	"sync"
	"time"

	"pterodesk/internal/api"
	"pterodesk/internal/database"
	"pterodesk/internal/panel"
)

// --- Server Bindings ---

// GetServers returns all servers from the active panel (alias for ListServers)
func (a *App) GetServers() ([]api.Server, error) {
	if err := a.checkSessionLock(); err != nil {
		return nil, err
	}
	return a.ListServers()
}

// ListServers lists servers from the active panel's Client API
func (a *App) ListServers() ([]api.Server, error) {
	client, err := a.requireClientAPI()
	if err != nil {
		return nil, err
	}
	return client.ListServers(a.ctx)
}

// GetServerDetails retrieves full details for a server (alias for GetServer)
func (a *App) GetServerDetails(identifier string) (*api.Server, error) {
	if err := a.checkSessionLock(); err != nil {
		return nil, err
	}
	return a.GetServer(identifier)
}

// GetServer retrieves a specific server
func (a *App) GetServer(identifier string) (*api.Server, error) {
	client, err := a.requireClientAPI()
	if err != nil {
		return nil, err
	}
	// Track as recently accessed
	server, err := client.GetServer(a.ctx, identifier)
	if err != nil {
		return nil, err
	}
	a.db.SaveRecentServer(database.RecentServerRecord{
		PanelID:    a.panelManager.GetActivePanelID(),
		ServerID:   identifier,
		ServerName: server.Name,
	})
	return server, nil
}

// GetServerResources gets current resource usage
func (a *App) GetServerResources(identifier string) (*api.ResourceUsage, error) {
	client, err := a.requireClientAPI()
	if err != nil {
		return nil, err
	}
	return client.GetServerResources(a.ctx, identifier)
}

// SendPowerAction sends a power signal to a server
func (a *App) SendPowerAction(identifier string, signal string) error {
	client, err := a.requireClientAPI()
	if err != nil {
		return err
	}
	if err := client.SendPowerAction(a.ctx, identifier, signal); err != nil {
		a.logActivity(a.panelManager.GetActivePanelID(), "", identifier, "server.power."+signal, "error", err.Error())
		return err
	}
	a.logActivity(a.panelManager.GetActivePanelID(), "", identifier, "server.power."+signal, "success", "")
	return nil
}

// --- Dashboard Bindings ---

// GetDashboardStats retrieves dashboard statistics
func (a *App) GetDashboardStats() (*panel.DashboardStats, error) {
	if err := a.checkSessionLock(); err != nil {
		return nil, err
	}
	stats := &panel.DashboardStats{}

	panels, err := a.panelManager.GetAllPanels()
	if err != nil {
		return nil, err
	}
	stats.TotalPanels = len(panels)

	activePanel, err := a.panelManager.GetActivePanel()
	if err == nil && activePanel != nil {
		stats.ActivePanel = activePanel.ID
		stats.ActivePanelName = activePanel.Name

		// Get server stats from Client API
		client, err := a.panelManager.GetClientAPI()
		if err == nil {
			servers, err := client.ListServers(a.ctx)
			if err == nil {
				stats.TotalServers = len(servers)
				var statsMu sync.Mutex
				a.ensureResourceManager().RunBounded(a.ctx, len(servers), func(taskCtx context.Context, idx int) {
					reqCtx, cancel := context.WithTimeout(taskCtx, 8*time.Second)
					res, rErr := client.GetServerResources(reqCtx, servers[idx].Identifier)
					cancel()
					if rErr == nil {
						statsMu.Lock()
						switch res.CurrentState {
						case "running":
							stats.RunningServers++
						case "offline", "":
							stats.OfflineServers++
						}
						statsMu.Unlock()
					}
				})
			}
		}

		// Get node count from Application API
		appAPI, err := a.panelManager.GetAppAPI()
		if err == nil {
			nodes, err := appAPI.ListNodes(a.ctx)
			if err == nil {
				stats.TotalNodes = len(nodes)
			}
		}
	}

	return stats, nil
}

// GetRecentActivities returns recent activity logs
func (a *App) GetRecentActivities() ([]database.ActivityRecord, error) {
	if err := a.checkSessionLock(); err != nil {
		return nil, err
	}
	return a.db.GetActivities(50)
}

// GetRecentServers returns recently accessed servers
func (a *App) GetRecentServers() ([]database.RecentServerRecord, error) {
	if err := a.checkSessionLock(); err != nil {
		return nil, err
	}
	return a.db.GetRecentServers(10)
}

// --- Database Bindings ---

// ListDatabases lists databases for a server
func (a *App) ListDatabases(identifier string) ([]api.Database, error) {
	client, err := a.requireClientAPI()
	if err != nil {
		return nil, err
	}
	return client.ListDatabases(a.ctx, identifier)
}

// --- Extended Backups Bindings ---

// ListBackups lists backups for a server
func (a *App) ListBackups(serverID string) ([]api.Backup, error) {
	client, err := a.requireClientAPI()
	if err != nil {
		return nil, err
	}
	return client.ListBackups(a.ctx, serverID)
}

// CreateBackup creates a new backup
func (a *App) CreateBackup(serverID, name string, isLocked bool, ignored string) (*api.Backup, error) {
	client, err := a.requireClientAPI()
	if err != nil {
		return nil, err
	}
	backup, err := client.CreateBackupWithOptions(a.ctx, serverID, name, isLocked, ignored)
	if err != nil {
		a.logActivity("", "", serverID, "backup:create", "failed", err.Error())
		return nil, err
	}
	a.logActivity("", "", serverID, "backup:create", "success", fmt.Sprintf("Backup %s created", backup.Name))
	return backup, nil
}

// GetBackupDownloadURL retrieves the download URL for a backup
func (a *App) GetBackupDownloadURL(serverID, backupUUID string) (string, error) {
	if err := a.checkSessionLock(); err != nil {
		return "", err
	}
	client, err := a.panelManager.GetClientAPI()
	if err != nil {
		return "", err
	}
	return client.GetBackupDownloadURL(a.ctx, serverID, backupUUID)
}

// ToggleBackupLock toggles the locked state of a backup
func (a *App) ToggleBackupLock(serverID, backupUUID string) (*api.Backup, error) {
	client, err := a.requireClientAPI()
	if err != nil {
		return nil, err
	}
	return client.ToggleBackupLock(a.ctx, serverID, backupUUID)
}

// RestoreBackup restores a backup
func (a *App) RestoreBackup(serverID, backupUUID string, truncate bool) error {
	client, err := a.requireClientAPI()
	if err != nil {
		return err
	}
	err = client.RestoreBackup(a.ctx, serverID, backupUUID, truncate)
	if err != nil {
		a.logActivity("", "", serverID, "backup:restore", "failed", err.Error())
		return err
	}
	a.logActivity("", "", serverID, "backup:restore", "success", "Backup restored")
	return nil
}

// DeleteBackup deletes a backup
func (a *App) DeleteBackup(serverID, backupUUID string) error {
	client, err := a.requireClientAPI()
	if err != nil {
		return err
	}
	err = client.DeleteBackup(a.ctx, serverID, backupUUID)
	if err != nil {
		a.logActivity("", "", serverID, "backup:delete", "failed", err.Error())
		return err
	}
	a.logActivity("", "", serverID, "backup:delete", "success", "Backup deleted")
	return nil
}

// --- Subusers Bindings ---

// ListSubusers lists subusers of a server
func (a *App) ListSubusers(serverID string) ([]api.Subuser, error) {
	client, err := a.requireClientAPI()
	if err != nil {
		return nil, err
	}
	return client.ListSubusers(a.ctx, serverID)
}

// CreateSubuser invites or adds a subuser
func (a *App) CreateSubuser(serverID, email string, permissions []string) (*api.Subuser, error) {
	client, err := a.requireClientAPI()
	if err != nil {
		return nil, err
	}
	subuser, err := client.CreateSubuser(a.ctx, serverID, email, permissions)
	if err != nil {
		a.logActivity("", "", serverID, "subuser:create", "failed", err.Error())
		return nil, err
	}
	a.logActivity("", "", serverID, "subuser:create", "success", fmt.Sprintf("Added subuser %s", email))
	return subuser, nil
}

// UpdateSubuser updates permissions for a subuser
func (a *App) UpdateSubuser(serverID, subuserUUID string, permissions []string) (*api.Subuser, error) {
	client, err := a.requireClientAPI()
	if err != nil {
		return nil, err
	}
	return client.UpdateSubuser(a.ctx, serverID, subuserUUID, permissions)
}

// DeleteSubuser removes a subuser
func (a *App) DeleteSubuser(serverID, subuserUUID string) error {
	client, err := a.requireClientAPI()
	if err != nil {
		return err
	}
	err = client.DeleteSubuser(a.ctx, serverID, subuserUUID)
	if err != nil {
		a.logActivity("", "", serverID, "subuser:delete", "failed", err.Error())
		return err
	}
	a.logActivity("", "", serverID, "subuser:delete", "success", "Subuser removed")
	return nil
}

// --- Schedules Bindings ---

// ListSchedules returns schedules for a server
func (a *App) ListSchedules(serverID string) ([]api.Schedule, error) {
	client, err := a.requireClientAPI()
	if err != nil {
		return nil, err
	}
	return client.ListSchedules(a.ctx, serverID)
}

// CreateSchedule adds a schedule to a server
func (a *App) CreateSchedule(serverID, name string, cron api.CronExpression, isActive, onlyWhenOnline bool) (*api.Schedule, error) {
	client, err := a.requireClientAPI()
	if err != nil {
		return nil, err
	}
	return client.CreateSchedule(a.ctx, serverID, name, cron, isActive, onlyWhenOnline)
}

// TriggerSchedule runs a schedule immediately
func (a *App) TriggerSchedule(serverID string, scheduleID int) error {
	client, err := a.requireClientAPI()
	if err != nil {
		return err
	}
	return client.TriggerSchedule(a.ctx, serverID, scheduleID)
}

// DeleteSchedule deletes a schedule
func (a *App) DeleteSchedule(serverID string, scheduleID int) error {
	client, err := a.requireClientAPI()
	if err != nil {
		return err
	}
	return client.DeleteSchedule(a.ctx, serverID, scheduleID)
}

// --- Client Server Network (Allocations) Bindings ---

// ListServerAllocations lists all network allocations for a server
func (a *App) ListServerAllocations(serverID string) ([]api.Allocation, error) {
	client, err := a.requireClientAPI()
	if err != nil {
		return nil, err
	}
	return client.ListAllocations(a.ctx, serverID)
}

// AssignServerAllocation assigns a new allocation to the server
func (a *App) AssignServerAllocation(serverID string) (*api.Allocation, error) {
	client, err := a.requireClientAPI()
	if err != nil {
		return nil, err
	}
	alloc, err := client.AssignAllocation(a.ctx, serverID)
	if err != nil {
		a.logActivity("", "", serverID, "network:assign", "failed", err.Error())
		return nil, err
	}
	a.logActivity("", "", serverID, "network:assign", "success", fmt.Sprintf("Assigned port %d", alloc.Port))
	return alloc, nil
}

// SetServerAllocationNote updates the note for an allocation
func (a *App) SetServerAllocationNote(serverID string, allocationID int, notes string) (*api.Allocation, error) {
	client, err := a.requireClientAPI()
	if err != nil {
		return nil, err
	}
	alloc, err := client.SetAllocationNote(a.ctx, serverID, allocationID, notes)
	if err != nil {
		a.logActivity("", "", serverID, "network:note", "failed", err.Error())
		return nil, err
	}
	a.logActivity("", "", serverID, "network:note", "success", fmt.Sprintf("Updated note for port %d", alloc.Port))
	return alloc, nil
}

// SetServerPrimaryAllocation sets an allocation as primary
func (a *App) SetServerPrimaryAllocation(serverID string, allocationID int) error {
	client, err := a.requireClientAPI()
	if err != nil {
		return err
	}
	err = client.SetPrimaryAllocation(a.ctx, serverID, allocationID)
	if err != nil {
		a.logActivity("", "", serverID, "network:primary", "failed", err.Error())
		return err
	}
	a.logActivity("", "", serverID, "network:primary", "success", fmt.Sprintf("Set allocation %d as primary", allocationID))
	return nil
}

// UnassignServerAllocation deletes an allocation from the server
func (a *App) UnassignServerAllocation(serverID string, allocationID int) error {
	client, err := a.requireClientAPI()
	if err != nil {
		return err
	}
	err = client.UnassignAllocation(a.ctx, serverID, allocationID)
	if err != nil {
		a.logActivity("", "", serverID, "network:unassign", "failed", err.Error())
		return err
	}
	a.logActivity("", "", serverID, "network:unassign", "success", fmt.Sprintf("Unassigned allocation %d", allocationID))
	return nil
}

// --- Startup & Environment Bindings ---

// GetServerStartup gets full startup configuration including commands, docker images, and variables
func (a *App) GetServerStartup(identifier string) (*api.ServerStartupConfig, error) {
	client, err := a.requireClientAPI()
	if err != nil {
		return nil, err
	}
	return client.GetStartupConfiguration(a.ctx, identifier)
}

// UpdateServerStartupVariable updates a startup environment variable
func (a *App) UpdateServerStartupVariable(identifier, key, value string) (*api.StartupVariable, error) {
	client, err := a.requireClientAPI()
	if err != nil {
		return nil, err
	}
	updated, err := client.UpdateStartupVariable(a.ctx, identifier, key, value)
	if err != nil {
		a.logActivity("", "", identifier, "startup:variable_update", "failed", fmt.Sprintf("Failed to update %s: %s", key, err.Error()))
		return nil, err
	}
	a.logActivity("", "", identifier, "startup:variable_update", "success", fmt.Sprintf("Updated %s", key))
	return updated, nil
}

// UpdateServerDockerImage updates the server's Docker image
func (a *App) UpdateServerDockerImage(identifier, dockerImage string) error {
	client, err := a.requireClientAPI()
	if err != nil {
		return err
	}
	err = client.UpdateDockerImage(a.ctx, identifier, dockerImage)
	if err != nil {
		a.logActivity("", "", identifier, "startup:docker_image_update", "failed", fmt.Sprintf("Failed to update docker image: %s", err.Error()))
		return err
	}
	a.logActivity("", "", identifier, "startup:docker_image_update", "success", fmt.Sprintf("Updated image to %s", dockerImage))
	return nil
}

// RenameServer renames a server and its description
func (a *App) RenameServer(identifier, name, description string) error {
	client, err := a.requireClientAPI()
	if err != nil {
		return err
	}
	err = client.RenameServer(a.ctx, identifier, name, description)
	if err != nil {
		a.logActivity("", "", identifier, "server:rename", "failed", fmt.Sprintf("Failed to rename server: %s", err.Error()))
		return err
	}
	a.logActivity("", "", identifier, "server:rename", "success", fmt.Sprintf("Server renamed to %s", name))
	return nil
}

// ReinstallServer triggers server reinstallation
func (a *App) ReinstallServer(identifier string) error {
	client, err := a.requireClientAPI()
	if err != nil {
		return err
	}
	err = client.ReinstallServer(a.ctx, identifier)
	if err != nil {
		a.logActivity("", "", identifier, "server:reinstall", "failed", fmt.Sprintf("Failed to reinstall server: %s", err.Error()))
		return err
	}
	a.logActivity("", "", identifier, "server:reinstall", "success", "Server reinstallation initiated")
	return nil
}
