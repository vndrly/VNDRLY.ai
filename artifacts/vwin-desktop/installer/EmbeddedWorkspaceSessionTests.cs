using System;
internal static class EmbeddedWorkspaceSessionTests
{
    static void Main()
    {
        foreach (var path in new[] {"/login", "/login/", "/login?partner=1", "/switch-account", "/gate/login", "/site-security/login", "/logout", "/sign-out"})
            if (!EmbeddedWorkspaceSession.ReturnsHome(path)) throw new Exception("Embedded sign-in must return home: " + path);
        foreach (var path in new[] {"/site-security", "/gate/map", "/work-hub", "/login-help", "/api/auth/me"})
            if (EmbeddedWorkspaceSession.ReturnsHome(path)) throw new Exception("Product route captured: " + path);
        if (!EmbeddedWorkspaceSession.IsLogoutRequest("/api/auth/logout?source=web") || EmbeddedWorkspaceSession.IsLogoutRequest("/api/auth/logout-other"))
            throw new Exception("Logout boundary must be exact");
        Console.WriteLine("Embedded workspace session: 15 checks passed.");
    }
}
