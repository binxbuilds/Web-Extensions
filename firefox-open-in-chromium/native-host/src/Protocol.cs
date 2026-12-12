// Firefox native messaging: one message is a 4-byte little-endian length, then the UTF-8 JSON.

using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;

internal static class Protocol
{
    // Requests from the add-on are small. Anything bigger is refused, as Firefox does.
    const uint MaxRequestBytes = 64 * 1024;

    // Reads one message. Throws an Exception with a readable message when the message is bad.
    public static object Read(Stream input)
    {
        byte[] header = ReadExactly(input, 4);
        if (header == null) throw new InvalidDataException("Input closed before a full request arrived");

        uint length = (uint)(header[0] | (header[1] << 8) | (header[2] << 16) | (header[3] << 24));
        if (length > MaxRequestBytes) throw new InvalidDataException("Request too large");

        byte[] body = ReadExactly(input, (int)length);
        if (body == null) throw new InvalidDataException("Input closed before a full request arrived");

        try
        {
            return new JavaScriptSerializer().DeserializeObject(Encoding.UTF8.GetString(body));
        }
        catch (Exception)
        {
            throw new InvalidDataException("Request is not valid JSON");
        }
    }

    public static void Write(Stream output, object message)
    {
        byte[] body = Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(message));
        int n = body.Length;
        byte[] header = { (byte)n, (byte)(n >> 8), (byte)(n >> 16), (byte)(n >> 24) };
        output.Write(header, 0, header.Length);
        output.Write(body, 0, body.Length);
        output.Flush();
    }

    // Returns exactly count bytes, or null when the stream ends first.
    static byte[] ReadExactly(Stream input, int count)
    {
        byte[] buffer = new byte[count];
        int done = 0;
        while (done < count)
        {
            int read = input.Read(buffer, done, count - done);
            if (read <= 0) return null;
            done += read;
        }
        return buffer;
    }
}
