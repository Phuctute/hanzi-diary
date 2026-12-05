using System;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("Hanzi Diary")]
[assembly: AssemblyProduct("Hanzi Diary")]
[assembly: AssemblyDescription("Hanzi Diary - Desktop App (WebView2)")]
[assembly: AssemblyVersion("3.0.105.0")]
[assembly: AssemblyFileVersion("3.0.105.0")]

namespace HanziDiaryApp
{
    internal static class Program
    {
        private const string AppUrl = "https://p.vql.vn/";
        private const string RuntimeVersion = "3.0.105";

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool SetDllDirectory(string lpPathName);

        [STAThread]
        private static void Main()
        {
            PrepareEmbeddedDependencies();

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new MainForm());
        }

        private static void PrepareEmbeddedDependencies()
        {
            string runtimeDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "HanziDiary",
                "runtime",
                RuntimeVersion
            );
            Directory.CreateDirectory(runtimeDir);

            string loaderPath = Path.Combine(runtimeDir, "WebView2Loader.dll");
            ExtractResourceIfMissing("WebView2Loader.dll", loaderPath);
            SetDllDirectory(runtimeDir);

            AppDomain.CurrentDomain.AssemblyResolve += (sender, args) =>
            {
                string shortName = new AssemblyName(args.Name).Name + ".dll";
                using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream(shortName))
                {
                    if (s == null) return null;
                    byte[] data = new byte[s.Length];
                    s.Read(data, 0, data.Length);
                    return Assembly.Load(data);
                }
            };
        }

        private static void ExtractResourceIfMissing(string resourceName, string targetPath)
        {
            using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream(resourceName))
            {
                if (s == null) return;
                long expectedLength = s.Length;
                if (File.Exists(targetPath) && new FileInfo(targetPath).Length == expectedLength)
                    return;

                string tmpPath = targetPath + "." + Guid.NewGuid().ToString("N") + ".tmp";
                try
                {
                    using (FileStream fs = new FileStream(tmpPath, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                    {
                        s.CopyTo(fs);
                    }
                    File.Move(tmpPath, targetPath);
                }
                catch (IOException)
                {
                    if (!File.Exists(targetPath) || new FileInfo(targetPath).Length != expectedLength)
                        throw;
                }
                finally
                {
                    if (File.Exists(tmpPath))
                    {
                        try { File.Delete(tmpPath); } catch { }
                    }
                }
            }
        }

        private sealed class MainForm : Form
        {
            private readonly WebView2 _webView;

            public MainForm()
            {
                Text = "Hanzi Diary";
                Width = 1280;
                Height = 840;
                MinimumSize = new Size(420, 600);
                StartPosition = FormStartPosition.CenterScreen;
                BackColor = Color.FromArgb(2, 122, 179);

                try
                {
                    Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
                }
                catch { }

                _webView = new WebView2
                {
                    Dock = DockStyle.Fill,
                    DefaultBackgroundColor = Color.White
                };
                Controls.Add(_webView);

                Load += OnFormLoad;
            }

            private async void OnFormLoad(object sender, EventArgs e)
            {
                try
                {
                    string userDataDir = Path.Combine(
                        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                        "HanziDiary",
                        "WebView2Data"
                    );
                    Directory.CreateDirectory(userDataDir);

                    var options = new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required");
                    var env = await CoreWebView2Environment.CreateAsync(null, userDataDir, options);
                    await _webView.EnsureCoreWebView2Async(env);

                    var core = _webView.CoreWebView2;
                    core.Settings.UserAgent = core.Settings.UserAgent + " HanziDiaryDesktop/3.0.105";
                    core.Settings.IsStatusBarEnabled = false;
                    core.Settings.AreDefaultContextMenusEnabled = true;
                    core.Settings.IsZoomControlEnabled = true;

                    core.DocumentTitleChanged += (s, ev) =>
                    {
                        if (!string.IsNullOrWhiteSpace(core.DocumentTitle))
                            Text = core.DocumentTitle;
                    };

                    core.NewWindowRequested += (s, ev) =>
                    {
                        Uri targetUri;
                        if (!string.IsNullOrEmpty(ev.Uri) &&
                            Uri.TryCreate(ev.Uri, UriKind.Absolute, out targetUri) &&
                            targetUri.Scheme == Uri.UriSchemeHttps &&
                            targetUri.Host.Equals("p.vql.vn", StringComparison.OrdinalIgnoreCase))
                        {
                            ev.Handled = true;
                            core.Navigate(ev.Uri);
                        }
                    };

                    _webView.Source = new Uri(AppUrl);
                }
                catch (WebView2RuntimeNotFoundException)
                {
                    MessageBox.Show(
                        "Máy tính chưa cài Microsoft Edge WebView2 Runtime.\nHệ thống sẽ mở trang tải chính thức của Microsoft để bạn cài đặt (chỉ mất vài giây).",
                        "Hanzi Diary",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Information
                    );
                    System.Diagnostics.Process.Start("https://go.microsoft.com/fwlink/p/?LinkId=2124703");
                    Close();
                }
                catch (Exception ex)
                {
                    MessageBox.Show(
                        "Không thể khởi tạo Hanzi Diary:\n" + ex.Message,
                        "Hanzi Diary",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error
                    );
                }
            }
        }
    }
}
