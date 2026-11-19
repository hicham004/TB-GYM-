using TB.Gym.Modules.Training;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's T7 (TRN-012): a program's copy of how to do one of its exercises names its program and its
/// exercise, keeps the library's words as typed with their line breaks, holds none for blank words, and refuses more than
/// the library's own 8,000 characters.
/// </summary>
[TestClass]
public sealed class T7ProgramInstructionsDomainTests
{
    private static readonly Guid TenantId = Guid.Parse("10000000-0000-0000-0000-0000000000e7");
    private static readonly Guid ProgramId = Guid.Parse("20000000-0000-0000-0000-0000000000e7");
    private static readonly Guid SquatId = Guid.Parse("30000000-0000-0000-0000-0000000000e7");

    [TestMethod]
    public void ACopyKeepsTheLibrarysWordsWithTheirLineBreaks()
    {
        var copy = ProgramExerciseInstruction.Copy(TenantId, ProgramId, SquatId, "  Brace.\nSit between the hips.\n\nDrive up.  ");

        Assert.AreEqual(
            (TenantId, ProgramId, SquatId, "Brace.\nSit between the hips.\n\nDrive up."),
            (copy.TenantId, copy.MesocycleId, copy.ExerciseId, copy.Text));
    }

    [TestMethod]
    [DataRow(null)]
    [DataRow("")]
    [DataRow(" \n\t ")]
    public void ALiftWithNoWordsGetsACopyHoldingNone(string? text) =>
        Assert.IsNull(ProgramExerciseInstruction.Copy(TenantId, ProgramId, SquatId, text).Text);

    [TestMethod]
    public void WordsUpToTheLibrarysLimitAreKeptAndOneMoreIsRefused()
    {
        var longest = new string('a', ProgramExerciseInstruction.MaximumTextLength);
        Assert.AreEqual(8_000, ProgramExerciseInstruction.Copy(TenantId, ProgramId, SquatId, longest).Text!.Length);

        Assert.ThrowsExactly<ArgumentException>(() =>
            ProgramExerciseInstruction.Copy(TenantId, ProgramId, SquatId, longest + "a"));
    }

    [TestMethod]
    public void ACopyNamesItsWorkspaceProgramAndExercise()
    {
        Assert.ThrowsExactly<ArgumentException>(() => ProgramExerciseInstruction.Copy(Guid.Empty, ProgramId, SquatId, "Brace."));
        Assert.ThrowsExactly<ArgumentException>(() => ProgramExerciseInstruction.Copy(TenantId, Guid.Empty, SquatId, "Brace."));
        Assert.ThrowsExactly<ArgumentException>(() => ProgramExerciseInstruction.Copy(TenantId, ProgramId, Guid.Empty, "Brace."));
    }
}
