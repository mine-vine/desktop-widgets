# Громкость системы (Windows Core Audio) для островка: команды через stdin, ответ — строка JSON.
#   get            → {"vol":0.45,"mute":false,"dev":"{id}","name":"Наушники (WH-1000XM5)"}
#   step 0.02      → прибавить/убавить (отрицательное число) и ответить новым значением
#   set 0.5 / mute → задать громкость / переключить «без звука»
# dev/name — текущее устройство вывода: по смене островок пишет «Наушники подключены».
# Устройство вывода берём каждый раз заново: пользователь мог переключиться на наушники.
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -Language CSharp -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
    int RegisterControlChangeNotify(IntPtr p);
    int UnregisterControlChangeNotify(IntPtr p);
    int GetChannelCount(out uint n);
    int SetMasterVolumeLevel(float db, ref Guid ctx);
    int SetMasterVolumeLevelScalar(float level, ref Guid ctx);
    int GetMasterVolumeLevel(out float db);
    int GetMasterVolumeLevelScalar(out float level);
    int SetChannelVolumeLevel(uint ch, float db, ref Guid ctx);
    int SetChannelVolumeLevelScalar(uint ch, float level, ref Guid ctx);
    int GetChannelVolumeLevel(uint ch, out float db);
    int GetChannelVolumeLevelScalar(uint ch, out float level);
    int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid ctx);
    int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
}
[StructLayout(LayoutKind.Sequential)] struct PropKey { public Guid fmt; public int pid; }
[StructLayout(LayoutKind.Explicit)] struct PropVar { [FieldOffset(0)] public ushort vt; [FieldOffset(8)] public IntPtr p; [FieldOffset(16)] public IntPtr p2; }
[Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IPropertyStore {
    int GetCount(out uint n);
    int GetAt(uint i, out PropKey k);
    int GetValue(ref PropKey k, out PropVar v);
}
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
    int Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o);
    int OpenPropertyStore(int access, out IPropertyStore store);
    int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
}
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator {
    int EnumAudioEndpoints(int flow, int mask, out IntPtr devices);
    int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice device);
}
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator { }

public static class Vol {
    [DllImport("ole32.dll")] static extern int PropVariantClear(ref PropVar v);
    static readonly object outLock = new object();
    public static void Emit(string s) { lock (outLock) { Console.Out.WriteLine(s); Console.Out.Flush(); } }

    static string Esc(string s) {
        var b = new System.Text.StringBuilder();
        foreach (char c in s ?? "") { if (c == '"' || c == '\\') b.Append('\\').Append(c); else if (c < ' ') b.Append(' '); else b.Append(c); }
        return b.ToString();
    }
    static string Name(IMMDevice dev) {
        try {
            IPropertyStore st; if (dev.OpenPropertyStore(0, out st) != 0 || st == null) return "";
            var k = new PropKey { fmt = new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"), pid = 14 };   // PKEY_Device_FriendlyName
            PropVar v; if (st.GetValue(ref k, out v) != 0) return "";
            string s = v.vt == 31 ? Marshal.PtrToStringUni(v.p) : "";   // VT_LPWSTR
            PropVariantClear(ref v);
            return s ?? "";
        } catch { return ""; }
    }
    public static string Run(string cmd) {
        var en = (IMMDeviceEnumerator)new MMDeviceEnumerator();
        IMMDevice dev;
        Marshal.ThrowExceptionForHR(en.GetDefaultAudioEndpoint(0, 1, out dev));   // eRender, eMultimedia
        Guid iid = typeof(IAudioEndpointVolume).GUID;
        object o;
        Marshal.ThrowExceptionForHR(dev.Activate(ref iid, 23, IntPtr.Zero, out o));   // CLSCTX_ALL
        var ep = (IAudioEndpointVolume)o;
        Guid ctx = Guid.Empty;
        float v; bool m;
        ep.GetMasterVolumeLevelScalar(out v); ep.GetMute(out m);
        var parts = cmd.Split(' ');
        var inv = System.Globalization.CultureInfo.InvariantCulture;
        if (parts[0] == "step" && parts.Length > 1) {
            v = Math.Max(0f, Math.Min(1f, v + float.Parse(parts[1], inv)));
            ep.SetMasterVolumeLevelScalar(v, ref ctx);
            if (m && v > 0) { ep.SetMute(false, ref ctx); m = false; }   // крутят вверх — значит, хотят звук
        } else if (parts[0] == "set" && parts.Length > 1) {
            v = Math.Max(0f, Math.Min(1f, float.Parse(parts[1], inv)));
            ep.SetMasterVolumeLevelScalar(v, ref ctx);
        } else if (parts[0] == "mute") {
            m = !m; ep.SetMute(m, ref ctx);
        }
        string id; dev.GetId(out id);
        return "{\"vol\":" + Math.Round(v, 3).ToString(inv) + ",\"mute\":" + (m ? "true" : "false") +
               ",\"dev\":\"" + Esc(id) + "\",\"name\":\"" + Esc(Name(dev)) + "\"}";
    }
}
'@

$stdin = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), [System.Text.Encoding]::UTF8)
while ($null -ne ($line = $stdin.ReadLine())) {
    $cmd = $line.Trim()
    if (-not $cmd) { continue }
    try { [Vol]::Emit([Vol]::Run($cmd)) } catch { [Vol]::Emit('{"error":"audio"}') }
}
