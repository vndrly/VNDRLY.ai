using System;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;

internal static class ConversationStore
{
    private static readonly JavaScriptSerializer Json=new JavaScriptSerializer { MaxJsonLength=16*1024*1024 };
    private static string DirectoryFor(string scope)
    {
#if VWIN_TEST
        var root=Environment.GetEnvironmentVariable("VWIN_TEST_CONVERSATION_DIRECTORY");
        if(string.IsNullOrWhiteSpace(root))throw new InvalidOperationException("Isolated conversation directory required.");
#else
        var root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"VWIN","Conversations");
#endif
        using(var hash=SHA256.Create())return Path.Combine(root,BitConverter.ToString(hash.ComputeHash(Encoding.UTF8.GetBytes(scope))).Replace("-",""));
    }
    private static byte[] Purpose(string scope){return Encoding.UTF8.GetBytes("V/WIN conversation v1:"+scope);}
    private static void Write(string scope,string name,string[] turns)
    {
        var directory=DirectoryFor(scope);Directory.CreateDirectory(directory);var file=Path.Combine(directory,name);var temporary=file+"."+Guid.NewGuid().ToString("N")+".tmp";
        var bytes=Encoding.UTF8.GetBytes(Json.Serialize(turns));
        try{
            var encrypted=ProtectedData.Protect(bytes,Purpose(scope),DataProtectionScope.CurrentUser);
            using(var stream=new FileStream(temporary,FileMode.CreateNew,FileAccess.Write,FileShare.None)){stream.Write(encrypted,0,encrypted.Length);stream.Flush(true);}
            if(File.Exists(file))File.Replace(temporary,file,null);else File.Move(temporary,file);
        }finally{Array.Clear(bytes,0,bytes.Length);if(File.Exists(temporary))File.Delete(temporary);}
    }
    private static string[] Read(string scope,string name)
    {
        var file=Path.Combine(DirectoryFor(scope),name);if(!File.Exists(file))return new string[0];
        if(new FileInfo(file).Length>24*1024*1024)throw new InvalidDataException("Conversation exceeds the supported read size.");
        var bytes=ProtectedData.Unprotect(File.ReadAllBytes(file),Purpose(scope),DataProtectionScope.CurrentUser);
        try{return Json.Deserialize<string[]>(Encoding.UTF8.GetString(bytes))??new string[0];}finally{Array.Clear(bytes,0,bytes.Length);}
    }
    internal static void Save(string scope,string[] turns){Write(scope,"current.dat",turns);}
    internal static string[] Load(string scope){return Read(scope,"current.dat");}
    internal static string Archive(string scope,string[] turns){var name=DateTime.UtcNow.ToString("yyyyMMdd-HHmmss")+"-"+Guid.NewGuid().ToString("N")+".dat";Write(scope,name,turns);return name;}
    internal static string[] Archives(string scope){var directory=DirectoryFor(scope);return Directory.Exists(directory)?Directory.GetFiles(directory,"*.dat").Select(Path.GetFileName).Where(name=>name!="current.dat").OrderByDescending(name=>name,StringComparer.Ordinal).ToArray():new string[0];}
    internal static string[] LoadArchive(string scope,string name){if(name!=Path.GetFileName(name)||name=="current.dat"||!name.EndsWith(".dat",StringComparison.Ordinal))throw new InvalidDataException("Invalid archive identity.");return Read(scope,name);}
}
