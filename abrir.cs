// Abridor com o selo do Contador Certo: só inicia o Node.js original que está na pasta "programa".
using System; using System.Diagnostics; using System.IO; using System.Reflection;
[assembly: AssemblyTitle("Contador Certo")]
[assembly: AssemblyProduct("Contador Certo")]
[assembly: AssemblyVersion("0.1.0.0")]
static class Abrir {
  static int Main() {
    Console.Title = "Contador Certo";
    string p = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "programa"), node = Path.Combine(p, "node.exe");
    if (!File.Exists(node)) {
      Console.WriteLine("Extraia o ZIP inteiro antes de abrir: botão direito no arquivo, Extrair tudo.");
      Console.ReadLine();
      return 1;
    }
    using (Process n = Process.Start(new ProcessStartInfo(node, "--use-system-ca \"" + Path.Combine(p, "busca.js") + "\"") { UseShellExecute = false })) {
      n.WaitForExit();
      if (n.ExitCode != 0) { Console.WriteLine("O programa parou. Aperte Enter para fechar."); Console.ReadLine(); }
      return n.ExitCode;
    }
  }
}
