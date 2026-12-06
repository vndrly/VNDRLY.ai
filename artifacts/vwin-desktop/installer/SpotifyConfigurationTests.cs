using System;
using System.Text.RegularExpressions;

internal static class TestSpotifyEnvironment
{
    internal static string ProcessClient;
    internal static string UserClient;
    internal static string GetEnvironmentVariable(string name) { return ProcessClient; }
    internal static string GetEnvironmentVariable(string name, EnvironmentVariableTarget target) { return UserClient; }
}

internal sealed partial class WorkHubDesk
{
    static void Require(bool condition, string message) { if (!condition) throw new Exception(message); }
    static int Main()
    {
        try
        {
            TestSpotifyEnvironment.ProcessClient = TestSpotifyEnvironment.UserClient = null;
            var bundled = SpotifyClientId();
            Require(bundled != null && Regex.IsMatch(bundled, "^[a-fA-F0-9]{32}$"),
                "Fresh Windows install must have the public Spotify app configuration without a machine-local setting.");
            TestSpotifyEnvironment.UserClient = new string('2', 32);
            Require(SpotifyClientId() == new string('2', 32), "Preserve a valid user override.");
            TestSpotifyEnvironment.ProcessClient = new string('1', 32);
            Require(SpotifyClientId() == new string('1', 32), "Preserve process override precedence.");
            TestSpotifyEnvironment.ProcessClient = " ";
            Require(SpotifyClientId() == new string('2', 32), "Empty process configuration must not disable a configured user.");
            TestSpotifyEnvironment.ProcessClient = "invalid";
            TestSpotifyEnvironment.UserClient = "";
            Require(SpotifyClientId() == bundled, "Invalid local configuration must fall back to the registered bundled app.");
            Console.WriteLine("Spotify public configuration: 5 checks passed; no user environment or account changed.");
            return 0;
        }
        catch (Exception error) { Console.Error.WriteLine(error.Message); return 1; }
    }
}
