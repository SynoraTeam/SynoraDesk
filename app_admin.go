package main

import (
	"fmt"

	"pterodesk/internal/api"
)

// --- User Bindings (Application API) ---

// AdminListUsers lists panel users with server-side pagination and filters
func (a *App) AdminListUsers(opts api.ListOptions) (*api.PaginatedResult[api.User], error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	return appAPI.ListUsersPage(a.ctx, opts)
}

// AdminGetUser retrieves a single panel user by ID
func (a *App) AdminGetUser(id int) (*api.User, error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	return appAPI.GetUser(a.ctx, id)
}

// AdminCreateUser creates a new panel user
func (a *App) AdminCreateUser(req api.CreateUserRequest) (*api.User, error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	user, err := appAPI.CreateUser(a.ctx, req)
	if err != nil {
		return nil, err
	}
	a.logActivity(a.panelManager.GetActivePanelID(), "", "", "admin.user.create", "success", fmt.Sprintf("user:%s", user.Username))
	return user, nil
}

// AdminUpdateUser updates an existing panel user
func (a *App) AdminUpdateUser(id int, req api.UpdateUserRequest) (*api.User, error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	user, err := appAPI.UpdateUser(a.ctx, id, req)
	if err != nil {
		return nil, err
	}
	a.logActivity(a.panelManager.GetActivePanelID(), "", "", "admin.user.update", "success", fmt.Sprintf("user:%d", id))
	return user, nil
}

// AdminDeleteUser deletes a panel user
func (a *App) AdminDeleteUser(id int) error {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return err
	}
	if err := appAPI.DeleteUser(a.ctx, id); err != nil {
		return err
	}
	a.logActivity(a.panelManager.GetActivePanelID(), "", "", "admin.user.delete", "success", fmt.Sprintf("user:%d", id))
	return nil
}

// --- Server Bindings (Application API) ---

// AdminListServers lists servers with server-side pagination and filters
func (a *App) AdminListServers(opts api.ListOptions) (*api.PaginatedResult[api.AppServer], error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	return appAPI.ListServersPage(a.ctx, opts)
}

// AdminGetServer retrieves a server by internal ID
func (a *App) AdminGetServer(id int) (*api.AppServer, error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	return appAPI.GetServer(a.ctx, id)
}

// AdminCreateServer provisions a new server
func (a *App) AdminCreateServer(req api.CreateServerRequest) (*api.AppServer, error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	srv, err := appAPI.CreateServer(a.ctx, req)
	if err != nil {
		return nil, err
	}
	a.logActivity(a.panelManager.GetActivePanelID(), srv.Identifier, srv.Name, "admin.server.create", "success", fmt.Sprintf("server:%d", srv.ID))
	return srv, nil
}

// AdminUpdateServerDetails updates server details
func (a *App) AdminUpdateServerDetails(id int, req api.UpdateServerDetailsRequest) (*api.AppServer, error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	srv, err := appAPI.UpdateServerDetails(a.ctx, id, req)
	if err != nil {
		return nil, err
	}
	a.logActivity(a.panelManager.GetActivePanelID(), srv.Identifier, srv.Name, "admin.server.update_details", "success", fmt.Sprintf("server:%d", id))
	return srv, nil
}

// AdminUpdateServerBuild updates server build & resource limits
func (a *App) AdminUpdateServerBuild(id int, req api.UpdateServerBuildRequest) (*api.AppServer, error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	srv, err := appAPI.UpdateServerBuild(a.ctx, id, req)
	if err != nil {
		return nil, err
	}
	a.logActivity(a.panelManager.GetActivePanelID(), srv.Identifier, srv.Name, "admin.server.update_build", "success", fmt.Sprintf("server:%d", id))
	return srv, nil
}

// AdminUpdateServerStartup updates server startup configuration
func (a *App) AdminUpdateServerStartup(id int, req api.UpdateServerStartupRequest) (*api.AppServer, error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	srv, err := appAPI.UpdateServerStartup(a.ctx, id, req)
	if err != nil {
		return nil, err
	}
	a.logActivity(a.panelManager.GetActivePanelID(), srv.Identifier, srv.Name, "admin.server.update_startup", "success", fmt.Sprintf("server:%d", id))
	return srv, nil
}

// AdminSuspendServer suspends a server
func (a *App) AdminSuspendServer(id int) error {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return err
	}
	if err := appAPI.SuspendServer(a.ctx, id); err != nil {
		return err
	}
	a.logActivity(a.panelManager.GetActivePanelID(), "", "", "admin.server.suspend", "success", fmt.Sprintf("server:%d", id))
	return nil
}

// AdminUnsuspendServer unsuspends a server
func (a *App) AdminUnsuspendServer(id int) error {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return err
	}
	if err := appAPI.UnsuspendServer(a.ctx, id); err != nil {
		return err
	}
	a.logActivity(a.panelManager.GetActivePanelID(), "", "", "admin.server.unsuspend", "success", fmt.Sprintf("server:%d", id))
	return nil
}

// AdminReinstallServer triggers server reinstallation
func (a *App) AdminReinstallServer(id int) error {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return err
	}
	if err := appAPI.ReinstallServer(a.ctx, id); err != nil {
		return err
	}
	a.logActivity(a.panelManager.GetActivePanelID(), "", "", "admin.server.reinstall", "success", fmt.Sprintf("server:%d", id))
	return nil
}

// AdminDeleteServer deletes or force-deletes a server
func (a *App) AdminDeleteServer(id int, force bool) error {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return err
	}
	var errDel error
	if force {
		errDel = appAPI.ForceDeleteServer(a.ctx, id)
	} else {
		errDel = appAPI.DeleteServer(a.ctx, id)
	}
	if errDel != nil {
		return errDel
	}
	a.logActivity(a.panelManager.GetActivePanelID(), "", "", "admin.server.delete", "success", fmt.Sprintf("server:%d,force:%v", id, force))
	return nil
}

// --- Node Bindings (Application API) ---

// ListNodes lists all nodes
func (a *App) ListNodes() ([]api.Node, error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	return appAPI.ListNodes(a.ctx)
}

// AdminListNodes lists nodes with server-side pagination and filters
func (a *App) AdminListNodes(opts api.ListOptions) (*api.PaginatedResult[api.Node], error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	return appAPI.ListNodesPage(a.ctx, opts)
}

// GetNode retrieves a node
func (a *App) GetNode(id int) (*api.Node, error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	return appAPI.GetNode(a.ctx, id)
}

// AdminGetNodeConfiguration retrieves the Wings daemon configuration for a node
func (a *App) AdminGetNodeConfiguration(id int) (*api.NodeConfiguration, error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	return appAPI.GetNodeConfiguration(a.ctx, id)
}

// CreateNode creates a new node
func (a *App) CreateNode(req api.CreateNodeRequest) (*api.Node, error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	node, err := appAPI.CreateNode(a.ctx, req)
	if err != nil {
		return nil, err
	}
	a.logActivity(a.panelManager.GetActivePanelID(), "", "", "node.create", "success", "")
	return node, nil
}

// AdminUpdateNode updates an existing node
func (a *App) AdminUpdateNode(id int, req api.CreateNodeRequest) (*api.Node, error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	node, err := appAPI.UpdateNode(a.ctx, id, req)
	if err != nil {
		return nil, err
	}
	a.logActivity(a.panelManager.GetActivePanelID(), "", "", "node.update", "success", fmt.Sprintf("node:%d", id))
	return node, nil
}

// DeleteNode deletes a node
func (a *App) DeleteNode(id int) error {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return err
	}
	if err := appAPI.DeleteNode(a.ctx, id); err != nil {
		return err
	}
	a.logActivity(a.panelManager.GetActivePanelID(), "", "", "node.delete", "success", "")
	return nil
}

// --- Location Bindings (Application API) ---

// AdminListLocations lists locations with server-side pagination and filters
func (a *App) AdminListLocations(opts api.ListOptions) (*api.PaginatedResult[api.Location], error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	return appAPI.ListLocationsPage(a.ctx, opts)
}

// AdminGetLocation retrieves a location by ID
func (a *App) AdminGetLocation(id int) (*api.Location, error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	return appAPI.GetLocation(a.ctx, id)
}

// AdminCreateLocation creates a new location
func (a *App) AdminCreateLocation(req api.CreateLocationRequest) (*api.Location, error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	loc, err := appAPI.CreateLocation(a.ctx, req)
	if err != nil {
		return nil, err
	}
	a.logActivity(a.panelManager.GetActivePanelID(), "", "", "admin.location.create", "success", fmt.Sprintf("location:%s", loc.Short))
	return loc, nil
}

// AdminUpdateLocation updates an existing location
func (a *App) AdminUpdateLocation(id int, req api.CreateLocationRequest) (*api.Location, error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	loc, err := appAPI.UpdateLocation(a.ctx, id, req)
	if err != nil {
		return nil, err
	}
	a.logActivity(a.panelManager.GetActivePanelID(), "", "", "admin.location.update", "success", fmt.Sprintf("location:%d", id))
	return loc, nil
}

// AdminDeleteLocation deletes a location
func (a *App) AdminDeleteLocation(id int) error {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return err
	}
	if err := appAPI.DeleteLocation(a.ctx, id); err != nil {
		return err
	}
	a.logActivity(a.panelManager.GetActivePanelID(), "", "", "admin.location.delete", "success", fmt.Sprintf("location:%d", id))
	return nil
}

// --- Nest/Egg Bindings ---

// ListNests lists all nests
func (a *App) ListNests() ([]api.Nest, error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	return appAPI.ListNests(a.ctx)
}

// AdminListNests lists nests with server-side pagination
func (a *App) AdminListNests(opts api.ListOptions) (*api.PaginatedResult[api.Nest], error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	return appAPI.ListNestsPage(a.ctx, opts)
}

// ListEggs lists eggs for a nest
func (a *App) ListEggs(nestID int) ([]api.Egg, error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	return appAPI.ListEggs(a.ctx, nestID)
}

// AdminListEggs lists eggs for a nest with pagination
func (a *App) AdminListEggs(nestID int, opts api.ListOptions) (*api.PaginatedResult[api.Egg], error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	return appAPI.ListEggsPage(a.ctx, nestID, opts)
}

// AdminListAllEggs lists all eggs across the panel (native Pterodactyl v2 /eggs with v1 fallback)
func (a *App) AdminListAllEggs(opts api.ListOptions) (*api.PaginatedResult[api.Egg], error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	return appAPI.ListAllEggsPage(a.ctx, opts)
}

// AdminListTags lists egg/server tags on Pterodactyl API v2
func (a *App) AdminListTags(opts api.ListOptions) (*api.PaginatedResult[api.Tag], error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	return appAPI.ListTagsPage(a.ctx, opts)
}

// AdminGetEgg retrieves an egg with variables, config, and script
func (a *App) AdminGetEgg(nestID, eggID int) (*api.Egg, error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	return appAPI.GetEgg(a.ctx, nestID, eggID)
}

// --- Allocation Bindings ---

// ListNodeAllocations lists allocations for a node
func (a *App) ListNodeAllocations(nodeID int) ([]api.NodeAllocation, error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	return appAPI.ListNodeAllocations(a.ctx, nodeID)
}

// AdminListNodeAllocations lists allocations for a node with server-side pagination
func (a *App) AdminListNodeAllocations(nodeID int, opts api.ListOptions) (*api.PaginatedResult[api.NodeAllocation], error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	return appAPI.ListNodeAllocationsPage(a.ctx, nodeID, opts)
}

// AdminCreateNodeAllocations creates allocations on a node
func (a *App) AdminCreateNodeAllocations(nodeID int, req api.CreateAllocationRequest) error {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return err
	}
	if err := appAPI.CreateNodeAllocations(a.ctx, nodeID, req); err != nil {
		return err
	}
	a.logActivity(a.panelManager.GetActivePanelID(), "", "", "admin.allocation.create", "success", fmt.Sprintf("node:%d", nodeID))
	return nil
}

// AdminDeleteNodeAllocation deletes an allocation from a node
func (a *App) AdminDeleteNodeAllocation(nodeID, allocationID int) error {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return err
	}
	if err := appAPI.DeleteNodeAllocation(a.ctx, nodeID, allocationID); err != nil {
		return err
	}
	a.logActivity(a.panelManager.GetActivePanelID(), "", "", "admin.allocation.delete", "success", fmt.Sprintf("node:%d,alloc:%d", nodeID, allocationID))
	return nil
}

// --- Application API Server Database Bindings ---

// AdminListServerDatabases lists databases for a server via Application API
func (a *App) AdminListServerDatabases(serverID int, opts api.ListOptions) (*api.PaginatedResult[api.AppDatabase], error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	return appAPI.ListServerDatabases(a.ctx, serverID, opts)
}

// AdminGetServerDatabase retrieves a database (optionally with password)
func (a *App) AdminGetServerDatabase(serverID, databaseID int, includePassword bool) (*api.AppDatabase, error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	return appAPI.GetServerDatabase(a.ctx, serverID, databaseID, includePassword)
}

// AdminCreateServerDatabase creates a database for a server via Application API
func (a *App) AdminCreateServerDatabase(serverID int, req api.CreateAppDatabaseRequest) (*api.AppDatabase, error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	db, err := appAPI.CreateServerDatabase(a.ctx, serverID, req)
	if err != nil {
		return nil, err
	}
	a.logActivity(a.panelManager.GetActivePanelID(), "", "", "admin.database.create", "success", fmt.Sprintf("server:%d,db:%s", serverID, db.Database))
	return db, nil
}

// AdminResetServerDatabasePassword rotates a database password
func (a *App) AdminResetServerDatabasePassword(serverID, databaseID int) error {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return err
	}
	if err := appAPI.ResetServerDatabasePassword(a.ctx, serverID, databaseID); err != nil {
		return err
	}
	a.logActivity(a.panelManager.GetActivePanelID(), "", "", "admin.database.reset_password", "success", fmt.Sprintf("server:%d,db:%d", serverID, databaseID))
	return nil
}

// AdminDeleteServerDatabase deletes a server database
func (a *App) AdminDeleteServerDatabase(serverID, databaseID int) error {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return err
	}
	if err := appAPI.DeleteServerDatabase(a.ctx, serverID, databaseID); err != nil {
		return err
	}
	a.logActivity(a.panelManager.GetActivePanelID(), "", "", "admin.database.delete", "success", fmt.Sprintf("server:%d,db:%d", serverID, databaseID))
	return nil
}

// AdminProbePermissions checks Application API permissions across all admin modules (up to 3 retries)
func (a *App) AdminProbePermissions() (map[string]api.PermissionProbeStatus, error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	return appAPI.ProbePermissions(a.ctx), nil
}

// AdminCheckNodeHealth pings a single Wings node and returns reachability + latency in ms
func (a *App) AdminCheckNodeHealth(nodeID int) (*api.NodeHealthStatus, error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	node, err := appAPI.GetNode(a.ctx, nodeID)
	if err != nil {
		return nil, err
	}
	st := api.CheckNodeHealth(a.ctx, *node, nil)
	return &st, nil
}

// AdminCheckNodesHealth pings all nodes (or first page) concurrently and returns health + latency ms
func (a *App) AdminCheckNodesHealth() (map[int]api.NodeHealthStatus, error) {
	appAPI, err := a.requireAppAPI()
	if err != nil {
		return nil, err
	}
	nodes, err := appAPI.ListNodes(a.ctx)
	if err != nil {
		return nil, err
	}
	return api.CheckNodesHealth(a.ctx, nodes, nil), nil
}
