using System.Text.RegularExpressions;

// OAuth client IDs are public app identifiers, not account credentials.
// Ship the same registered PKCE app on every PC; each user still signs in separately.
internal static class SpotifyClientConfiguration
{
    private const string RegisteredClientId = "1b12cf2699b44c02bb8c2ef98275559c";

    internal static string Resolve(string processValue, string userValue)
    {
        foreach (var value in new[] { processValue, userValue, RegisteredClientId })
            if (!string.IsNullOrWhiteSpace(value) && Regex.IsMatch(value.Trim(), "^[a-fA-F0-9]{32}$"))
                return value.Trim();
        return null;
    }
}