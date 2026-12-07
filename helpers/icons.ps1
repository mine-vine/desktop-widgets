# Иконки файлов/ярлыков такими, какими их рисует Проводник (IShellItemImageFactory):
# работает и для ярлыков приложений из Microsoft Store, у которых нет пути к .exe.
# Аргументы: размер, затем пути. Вывод: по строке JSON {"i":номер,"data":"data:image/png;base64,..."} на путь.
param([int]$Size = 64, [Parameter(ValueFromRemainingArguments = $true)][string[]]$Paths)
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System; using System.IO; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices;
[ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IShellItemImageFactory { [PreserveSig] int GetImage(ShellIcon.SIZE size, int flags, out IntPtr phbm); }
public static class ShellIcon {
  [StructLayout(LayoutKind.Sequential)] public struct SIZE { public int cx, cy; }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
  static extern void SHCreateItemFromParsingName(string path, IntPtr pbc, [MarshalAs(UnmanagedType.LPStruct)] Guid riid, [MarshalAs(UnmanagedType.Interface)] out IShellItemImageFactory ppv);
  [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr h);
  public static string Png(string path, int size) {
    IShellItemImageFactory f;
    SHCreateItemFromParsingName(path, IntPtr.Zero, typeof(IShellItemImageFactory).GUID, out f);
    IntPtr hbm;
    // 0x4 = SIIGBF_ICONONLY (иконка, а не миниатюра содержимого), 0x1 = можно больше запрошенного
    if (f.GetImage(new SIZE { cx = size, cy = size }, 0x4 | 0x1, out hbm) != 0) return null;
    try {
      using (var raw = Image.FromHbitmap(hbm)) {
        // FromHbitmap теряет прозрачность — перечитываем те же байты как ARGB с предумноженной альфой
        var r = new Rectangle(0, 0, raw.Width, raw.Height);
        var bd = raw.LockBits(r, ImageLockMode.ReadOnly, raw.PixelFormat);
        try {
          using (var argb = new Bitmap(bd.Width, bd.Height, bd.Stride, PixelFormat.Format32bppPArgb, bd.Scan0))
          using (var ms = new MemoryStream()) {
            argb.Save(ms, ImageFormat.Png);
            return "data:image/png;base64," + Convert.ToBase64String(ms.ToArray());
          }
        } finally { raw.UnlockBits(bd); }
      }
    } finally { DeleteObject(hbm); }
  }
}
'@
for ($i = 0; $i -lt $Paths.Count; $i++) {
  $data = $null
  try { $data = [ShellIcon]::Png($Paths[$i], $Size) } catch {}
  Write-Output (@{ i = $i; data = $data } | ConvertTo-Json -Compress)
}
