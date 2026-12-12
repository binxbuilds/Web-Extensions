// Only absolute http and https addresses may reach a browser.

using System;

internal static class WebUrl
{
    const int MaxLength = 8192;

    // Returns the normalized address, or null when the value is not a web address.
    public static string Normalize(object value)
    {
        string text = value as string;
        if (string.IsNullOrEmpty(text) || text.Length > MaxLength) return null;
        // A quote could end the argument when the browser is started; a valid address never needs one.
        if (text.IndexOf('"') >= 0) return null;

        Uri uri;
        if (!Uri.TryCreate(text, UriKind.Absolute, out uri)) return null;
        if (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps) return null;
        if (string.IsNullOrEmpty(uri.Host)) return null;
        return uri.AbsoluteUri;
    }
}
