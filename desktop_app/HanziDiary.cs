using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;

[assembly: AssemblyTitle("Hanzi Diary")]
[assembly: AssemblyProduct("Hanzi Diary")]
[assembly: AssemblyDescription("Hanzi Diary - Học tiếng Trung Phồn thể")]
[assembly: AssemblyVersion("2.6.4.0")]
[assembly: AssemblyFileVersion("2.6.4.0")]

namespace HanziDiaryApp
{
    internal static class Program
    {
        private const string AppUrl = "https://p.vql.vn/";

        [STAThread]
        private static void Main()
        {
            string browser = FindBrowser();
            if (!string.IsNullOrEmpty(browser))
            {
                string profileDir = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "HanziDiary",
                    "Profile"
                );
                try { Directory.CreateDirectory(profileDir); } catch { }

                string args = string.Format(
                    "--app=\"{0}\" --user-data-dir=\"{1}\" --class=HanziDiary --no-first-run --no-default-browser-check",
                    AppUrl,
                    profileDir
                );

                Process.Start(new ProcessStartInfo
                {
                    FileName = browser,
                    Arguments = args,
                    UseShellExecute = false
                });
                return;
            }

            // Fallback: open in default browser if neither Edge nor Chrome is found
            Process.Start(new ProcessStartInfo
            {
                FileName = AppUrl,
                UseShellExecute = true
            });
        }

        private static string FindBrowser()
        {
            string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            string pf86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);

            string[] candidates = new[]
            {
                Path.Combine(pf86, @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(pf, @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(local, @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(pf, @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(pf86, @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(local, @"Google\Chrome\Application\chrome.exe")
            };

            foreach (string path in candidates)
            {
                if (!string.IsNullOrEmpty(path) && File.Exists(path))
                    return path;
            }
            return null;
        }
    }
}
