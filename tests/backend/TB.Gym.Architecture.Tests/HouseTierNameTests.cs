using System.Text.RegularExpressions;

namespace TB.Gym.Architecture.Tests;

/// <summary>
/// The house's tiers read Free · Pro · Max (SUB-019; the owner's Q3, 2 December 2026; trainee fix plan CX03a): no
/// sentence of the server says "Pro+", the code's <c>ProPlus</c>, since every sentence that names a tier takes it from
/// <c>HouseTierNames</c>. Comments may still say Pro+, and so may migrations, whose words were written before; nothing
/// else may.
/// </summary>
[TestClass]
public sealed partial class HouseTierNameTests
{
    private const string Needle = "Pro" + "+";

    private static readonly int[] SampleLinesSaying = [6, 7, 8, 9, 10, 12];

    [TestMethod]
    public void CX03aNoStringOfTheServerSaysProPlus()
    {
        var backend = Path.Combine(RepositoryRoot(), "src", "backend");
        var scanned = 0;
        var offenders = new List<string>();
        foreach (var file in Directory.EnumerateFiles(backend, "*.cs", SearchOption.AllDirectories))
        {
            var relative = Path.GetRelativePath(backend, file).Replace('\\', '/');
            if (relative.Contains("/obj/", StringComparison.Ordinal) ||
                relative.Contains("/bin/", StringComparison.Ordinal) ||
                relative.Contains("/Migrations/", StringComparison.Ordinal))
            {
                continue;
            }

            scanned++;
            var text = File.ReadAllText(file);
            foreach (var place in PlacesSaying(text))
            {
                offenders.Add($"{relative}:{LineOf(text, place)}");
            }
        }

        Assert.IsGreaterThan(300, scanned, "The scan read too few files to mean anything.");
        Assert.IsEmpty(
            offenders,
            $"A string of the server says \"{Needle}\": a person reads the tier as \"Pro\", from HouseTierNames. " +
            string.Join("; ", offenders));
    }

    /// <summary>
    /// The scan tells a string from a comment, so it can neither pass by reading nothing nor fail on a comment; a "//" in
    /// a string opens no comment, and a string nested in an interpolation hole is read too.
    /// </summary>
    [TestMethod]
    public void CX03aTheScanReadsStringsAndSkipsComments()
    {
        var source = string.Join(
            "\n",
            $"// {Needle} in a line comment",
            $"/// <summary>{Needle} in a document comment</summary>",
            $"/* {Needle} in a block comment */",
            $"var url = \"https://example.test\"; // {Needle} after a string",
            "var quote = '\"';",
            $"var plain = \"needs {Needle}.\";",
            $"var link = \"https://example.test/{Needle}\";",
            $"var made = $\"your {{tier}} {Needle} plan\";",
            $"var verbatim = @\"a \"\"{Needle}\"\" plan\";",
            $"var nested = $\"{{(open ? \"{Needle}\" : \"Max\")}} now\";",
            $"var raw = \"\"\"\n  {Needle}\n  \"\"\";");

        var lines = PlacesSaying(source).Select(place => LineOf(source, place)).ToArray();

        CollectionAssert.AreEqual(SampleLinesSaying, lines);
    }

    // Every place the needle stands outside a comment. Strings are read as tokens only so that a "//" inside one opens no
    // comment; a string nested in an interpolation hole splits into pieces whose words fall between tokens, which is why
    // everything that is not a comment counts. No name in code can hold a "+".
    private static IEnumerable<int> PlacesSaying(string text)
    {
        var comments = Token().Matches(text)
            .Where(match => match.Groups["c"].Success)
            .Select(match => (Start: match.Index, End: match.Index + match.Length))
            .ToArray();
        for (var at = text.IndexOf(Needle, StringComparison.Ordinal);
             at >= 0;
             at = text.IndexOf(Needle, at + Needle.Length, StringComparison.Ordinal))
        {
            if (!comments.Any(comment => at >= comment.Start && at < comment.End))
            {
                yield return at;
            }
        }
    }

    private static int LineOf(string text, int index) => text.AsSpan(0, index).Count('\n') + 1;

    // Comments first, so the leftmost token decides what each piece is: a comment, a string (raw, verbatim, regular, each
    // perhaps interpolated, since the $ stands before its quote) or a character, whose quote would otherwise open a string.
    [GeneratedRegex(
        """(?<c>//[^\n]*|/\*[\s\S]*?\*/)|(?<s>""\"[\s\S]*?""\"|@"(?:[^"]|"")*"|"(?:[^"\\\n]|\\.)*")|(?<ch>'(?:[^'\\\n]|\\.)')""")]
    private static partial Regex Token();

    private static string RepositoryRoot()
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null && !File.Exists(Path.Combine(directory.FullName, "TB.Gym.slnx")))
        {
            directory = directory.Parent;
        }

        Assert.IsNotNull(directory, "The repository root could not be located from the test output directory.");
        return directory.FullName;
    }
}
