using System;

internal static class EmbeddedWorkspaceSession
{
    internal static bool ReturnsHome(string path)
    {
        path = (path ?? "").Split('?', '#')[0].TrimEnd('/');
        return path == "/login" || path == "/switch-account" || path == "/logout" ||
            path == "/sign-out" || path == "/gate/login" || path == "/site-security/login";
    }
    internal static bool IsLogoutRequest(string path)
    {
        return (path ?? "").Split('?', '#')[0].TrimEnd('/') == "/api/auth/logout";
    }
}
