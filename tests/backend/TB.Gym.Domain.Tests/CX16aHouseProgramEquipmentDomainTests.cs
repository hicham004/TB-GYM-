using TB.Gym.Modules.ExerciseLibrary;
using TB.Gym.Modules.Training;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's CX16a (TRN-034): the house's programs read names the equipment a program needs in Training's
/// own <see cref="HouseProgramEquipment"/>, which Infrastructure maps from the library's <see cref="ExerciseEquipment"/>
/// by name. The two lists stay one, names and numbers, so the map never fails and the numbers keep the library's order.
/// </summary>
[TestClass]
public sealed class CX16aHouseProgramEquipmentDomainTests
{
    [TestMethod]
    public void CX16aEveryKindOfTheLibrarysEquipmentHasAHouseProgramKindOfTheSameNameAndNumber()
    {
        Assert.AreEqual(
            string.Join(", ", Enum.GetValues<ExerciseEquipment>().Select(kind => $"{kind} {(int)kind}")),
            string.Join(", ", Enum.GetValues<HouseProgramEquipment>().Select(kind => $"{kind} {(int)kind}")));
        Assert.AreEqual(
            "None 1, Barbell 2, Dumbbell 3, Kettlebell 4, Machine 5, Cable 6, Band 7, Bodyweight 8, SpecialtyBar 9, Other 10",
            string.Join(", ", Enum.GetValues<HouseProgramEquipment>().Select(kind => $"{kind} {(int)kind}")));

        foreach (var kind in Enum.GetValues<ExerciseEquipment>())
        {
            Assert.AreEqual((int)kind, (int)Enum.Parse<HouseProgramEquipment>(kind.ToString()), $"{kind} maps by name.");
        }
    }
}
