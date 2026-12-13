using System.Net.Mail;
using System.Text.RegularExpressions;
using TB.Gym.Infrastructure.Initialization;
using TB.Gym.Modules.ExerciseLibrary;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// UI plan R6.2d: the public homepage's pictures show a first-name cast in a workspace whose name was
/// checked against real businesses, chosen with a switch on the demo command, so the owner's own
/// demo keeps its full names. The same stories, people and keys; only the names change.
/// </summary>
[TestClass]
public sealed class DemoWorkspaceCastTests
{
    /// <summary>The gym floor's Back Squat, a step heavier each workout (CX48a).</summary>
    private static readonly decimal[] SquatSteps = [40m, 42.5m, 45m, 47.5m];

    /// <summary>The sample other names of the house's Back Squat and Plank (CX48a, the lead's call L426).</summary>
    private static readonly string[] SquatOtherNames = ["Squat", "سكوات", "skwat"];

    private static readonly string[] PlankOtherNames = ["بلانك"];

    [TestMethod]
    public void TheSampleCastKeepsEveryStoryAndDropsTheSurnames()
    {
        var atlas = DemoWorkspaceCast.Atlas;
        var sample = DemoWorkspaceCast.Sample;

        Assert.AreEqual("Atlas Performance", atlas.WorkspaceName);
        Assert.AreEqual("Oakline Strength", sample.WorkspaceName);
        Assert.HasCount(atlas.Clients.Count, sample.Clients);
        Assert.HasCount(atlas.Coaches.Count, sample.Coaches);
        Assert.HasCount(atlas.PendingInvites.Count, sample.PendingInvites);

        var everyone = new[] { sample.Owner }.Concat(sample.Coaches)
            .Select(staff => (staff.FirstName, staff.LastName, staff.Email))
            .Concat(sample.Clients.Select(client => (client.FirstName, client.LastName, client.Email)))
            .Concat(sample.PendingInvites.Select(invite => (invite.FirstName, invite.LastName, invite.Email)))
            .ToList();
        foreach (var (firstName, lastName, email) in everyone)
        {
            Assert.IsTrue(Regex.IsMatch(lastName, @"^[A-Z]\.$"), $"{firstName} keeps an initial only, not {lastName}.");
            Assert.IsTrue(MailAddress.TryCreate(email, out _), $"{email} is a valid address.");
            Assert.IsFalse(email.Contains("atlas", StringComparison.Ordinal), email);
        }

        Assert.AreEqual(everyone.Count, everyone.Select(person => person.Email).Distinct().Count(), "Every address is distinct.");
        Assert.AreEqual("karim@oakline.example", sample.Owner.Email);
        Assert.AreEqual("Karim H.", sample.Owner.DisplayName);

        foreach (var (before, after) in atlas.Clients.Zip(sample.Clients))
        {
            Assert.AreEqual(before.Key, after.Key);
            Assert.AreEqual(before.FirstName, after.FirstName);
            Assert.AreEqual(before.CoachKey, after.CoachKey);
            Assert.AreEqual(before.IsHero, after.IsHero);
            Assert.AreEqual(before.Plans, after.Plans);
            Assert.AreEqual(before.Blocks, after.Blocks);
            Assert.AreEqual(before.Pack, after.Pack, "Both casts have the demo's session pack (critique B17).");
            Assert.HasCount(before.Messages.Count, after.Messages);
            Assert.IsFalse(after.Welcome.Contains("Atlas", StringComparison.Ordinal), after.Welcome);
            Assert.IsFalse(after.Messages.Any(message => message.Text.Contains("Atlas", StringComparison.Ordinal)), after.FirstName);
            Assert.AreEqual(before.Messages[^1].Ago, after.Messages[^1].Ago, "A with-expression keeps the recent message's timing.");
        }

        var hero = sample.Clients.Single(client => client.IsHero);
        Assert.AreEqual("Maya F.", hero.DisplayName);
        Assert.AreEqual("maya.f@mail.example", hero.Email);
        Assert.StartsWith("Welcome to Oakline, Maya!", hero.Welcome);
        Assert.HasCount(4, hero.Pack!.Sessions);
        Assert.AreEqual(1, sample.Clients.Count(client => client.Pack is not null), "One client is on the pack.");
        Assert.AreEqual("Lynn B.", sample.Clients.Single(client => client.Key == "lynn").DisplayName);

        // The owner's own demo is untouched by the sample cast.
        Assert.AreEqual("Maya Fakhoury", atlas.Clients.Single(client => client.IsHero).DisplayName);
        Assert.AreEqual("lynn.boukhalil@mail.example", atlas.Clients.Single(client => client.Key == "lynn").Email);
        Assert.StartsWith("Welcome to Atlas, Maya!", atlas.Clients.Single(client => client.IsHero).Welcome);
    }

    /// <summary>
    /// Trainee fix plan T24a: the sample cast names the house's trainees as it names Oakline's clients, a first name and
    /// an initial, with the same stories; the house's staff and platform admin keep their names in both.
    /// </summary>
    [TestMethod]
    public void TheSampleCastNamesTheHousesTraineesByFirstNameAndInitial()
    {
        var atlas = DemoWorkspaceCast.Atlas.HouseTrainees;
        var sample = DemoWorkspaceCast.Sample.HouseTrainees;

        Assert.HasCount(atlas.Count, sample);
        foreach (var (before, after) in atlas.Zip(sample))
        {
            Assert.AreEqual(
                (before.Key, before.FirstName, before.Age, before.Story, before.Shows, before.JoinWeeksAgo, before.JoinWeekday),
                (after.Key, after.FirstName, after.Age, after.Story, after.Shows, after.JoinWeeksAgo, after.JoinWeekday));
            Assert.AreEqual($"{before.LastName[..1]}.", after.LastName);
            Assert.AreEqual($"{before.FirstName}.{before.LastName[..1]}@mail.example".ToLowerInvariant(), after.Email);
            Assert.IsTrue(MailAddress.TryCreate(after.Email, out _), after.Email);
        }

        Assert.AreEqual(sample.Count, sample.Select(trainee => trainee.Email).Distinct().Count(), "Every address is distinct.");
        Assert.AreEqual("lara.n@mail.example", sample.Single(trainee => trainee.Key == "lara").Email);
        Assert.AreEqual("lara.nehme@mail.example", atlas.Single(trainee => trainee.Key == "lara").Email);
        // Phase G's person (CX48a), named in either cast by the same rule, with the same story.
        Assert.AreEqual(
            ("Layal Haddad", "layal.haddad@mail.example", "Layal H.", "layal.h@mail.example", DemoHouseStory.GymFloor),
            (atlas.Single(trainee => trainee.Key == "layal").DisplayName, atlas.Single(trainee => trainee.Key == "layal").Email,
                sample.Single(trainee => trainee.Key == "layal").DisplayName, sample.Single(trainee => trainee.Key == "layal").Email,
                sample.Single(trainee => trainee.Key == "layal").Story));
        foreach (var story in Enum.GetValues<DemoHouseStory>())
        {
            Assert.IsTrue(atlas.Any(trainee => trainee.Story == story), $"Someone lives the {story} story.");
        }
    }

    /// <summary>
    /// Notes plan N9a2: TB Gym's own coaching space is built beside either cast, the same in both, so its made-up people
    /// (its staff, the platform admin and, since T24a, its trainees) share no name or address with anyone in Atlas or
    /// Oakline.
    /// </summary>
    [TestMethod]
    public void TheHouseHasPeopleOfItsOwnBesideEitherCast()
    {
        var house = new[] { DemoWorkspaceCast.HouseOwner, DemoWorkspaceCast.HouseCoach, DemoWorkspaceCast.PlatformAdmin };
        var castAddresses = new[] { DemoWorkspaceCast.Atlas, DemoWorkspaceCast.Sample }
            .SelectMany(people => new[] { people.Owner }.Concat(people.Coaches).Select(staff => staff.Email)
                .Concat(people.Clients.Select(client => client.Email))
                .Concat(people.PendingInvites.Select(invite => invite.Email)))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        var castFirstNames = new[] { DemoWorkspaceCast.Atlas.Owner }.Concat(DemoWorkspaceCast.Atlas.Coaches)
            .Select(staff => staff.FirstName)
            .Concat(DemoWorkspaceCast.Atlas.Clients.Select(client => client.FirstName))
            .Concat(DemoWorkspaceCast.Atlas.PendingInvites.Select(invite => invite.FirstName))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var staff in house)
        {
            Assert.IsTrue(MailAddress.TryCreate(staff.Email, out _), $"{staff.Email} is a valid address.");
            Assert.DoesNotContain(staff.Email, castAddresses, $"{staff.Email} belongs to the house alone.");
            Assert.DoesNotContain(staff.FirstName, castFirstNames, $"{staff.FirstName} is nobody else's name.");
        }

        Assert.AreEqual(house.Length, house.Select(staff => staff.Email).Distinct().Count());
        // No two of the house's trainees share a first name either (CX46a's nine beside T24a's fourteen), so a screen or a
        // summary line that names one by first name names one person.
        var traineeFirstNames = DemoWorkspaceCast.Atlas.HouseTrainees.Select(trainee => trainee.FirstName).ToList();
        Assert.AreEqual(traineeFirstNames.Count, traineeFirstNames.Distinct(StringComparer.OrdinalIgnoreCase).Count(), string.Join(", ", traineeFirstNames));
        var houseFirstNames = house.Select(staff => staff.FirstName).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var trainee in DemoWorkspaceCast.Atlas.HouseTrainees.Concat(DemoWorkspaceCast.Sample.HouseTrainees))
        {
            Assert.DoesNotContain(trainee.Email, castAddresses, $"{trainee.Email} belongs to the house alone.");
            Assert.DoesNotContain(trainee.FirstName, castFirstNames, $"{trainee.FirstName} is nobody else's name.");
            Assert.DoesNotContain(trainee.FirstName, houseFirstNames, $"{trainee.FirstName} is not the house's staff.");
        }
    }

    /// <summary>
    /// The trainee fix plan's CX48a: the gym floor's history stays inside Free (D4: seven exercises of one's own) and the
    /// library's ten (L354), logs every lift in reps at least once beside a hold and a walk, and two of the library's
    /// exercises carry sample other names (L426).
    /// </summary>
    [TestMethod]
    public void TheGymFloorsWorkoutsLogEveryLiftOnceAndAHoldAndAWalkEachTime()
    {
        var library = DemoWorkspaceCast.HouseExercises;
        var own = DemoWorkspaceCast.HouseGymFloorOwnExercises;
        var workouts = DemoWorkspaceCast.HouseGymFloorWorkouts;
        Assert.HasCount(10, library);
        Assert.IsLessThanOrEqualTo(7, own.Count, "Within Free's seven exercises of one's own.");
        Assert.AreEqual(
            ExerciseLogging.Minutes,
            own.Single(exercise => exercise.Key == DemoWorkspaceCast.HouseGymFloorWalkKey).Logging);

        var logged = workouts.SelectMany(workout => workout.Lines.Select(line => line.ExerciseKey)).ToHashSet();
        var lifts = library.Where(exercise => exercise.Logging == ExerciseLogging.Reps).Select(exercise => exercise.Key)
            .Concat(own.Where(exercise => exercise.Logging == ExerciseLogging.Reps).Select(exercise => exercise.Key))
            .ToList();
        Assert.HasCount(13, lifts);
        CollectionAssert.IsSubsetOf(lifts, logged.ToList(), "Every lift in reps is logged at least once.");
        Assert.IsTrue(
            workouts.All(workout => workout.Lines.Any(line => line.ExerciseKey == "plank" && line.Sets.All(set => set is { Repetitions: null, Seconds: > 0 })) &&
                workout.Lines.Any(line => line.ExerciseKey == DemoWorkspaceCast.HouseGymFloorWalkKey &&
                    line.Sets.All(set => set is { Repetitions: null, Kilograms: null, Seconds: > 0 } && set.Seconds % 60 == 0))),
            "Each workout holds Plank in seconds and the walk in whole minutes.");
        CollectionAssert.AreEqual(
            SquatSteps,
            workouts.Select(workout => workout.Lines.Single(line => line.ExerciseKey == "back-squat").Sets[0].Kilograms!.Value).ToArray());

        CollectionAssert.AreEqual(SquatOtherNames, library.Single(item => item.Key == "back-squat").OtherNames!.ToArray());
        CollectionAssert.AreEqual(PlankOtherNames, library.Single(item => item.Key == "plank").OtherNames!.ToArray());
        Assert.AreEqual(2, library.Count(item => item.OtherNames is { Count: > 0 }));
    }

    [TestMethod]
    public void TheCommandChoosesTheCastFromItsArguments()
    {
        Assert.IsTrue(DemoWorkspaceOptions.TryParse([DemoWorkspaceCommand.Name], out var plain));
        Assert.AreSame(DemoWorkspaceCast.Atlas, plain.People);
        Assert.AreEqual(DemoWorkspaceCommand.DefaultPassword, plain.Password);
        Assert.IsFalse(plain.CloseHouse);

        Assert.IsTrue(DemoWorkspaceOptions.TryParse([DemoWorkspaceCommand.Name, "--cast", "sample"], out var sample));
        Assert.AreSame(DemoWorkspaceCast.Sample, sample.People);

        // A copy that leaves this computer (scripts/test-copy-demo.ps1) closes the house after the build.
        Assert.IsTrue(DemoWorkspaceOptions.TryParse([DemoWorkspaceCommand.Name, "--house", "closed"], out var copy));
        Assert.AreEqual((DemoWorkspaceCast.Atlas, true), (copy.People, copy.CloseHouse));

        Assert.IsTrue(DemoWorkspaceOptions.TryParse(
            [DemoWorkspaceCommand.Name, "--cast", "atlas", "--password", "Another-Pass-1"], out var both));
        Assert.AreSame(DemoWorkspaceCast.Atlas, both.People);
        Assert.AreEqual("Another-Pass-1", both.Password);

        Assert.IsFalse(DemoWorkspaceOptions.TryParse([DemoWorkspaceCommand.Name, "--cast", "nope"], out _));
        Assert.IsFalse(DemoWorkspaceOptions.TryParse([DemoWorkspaceCommand.Name, "--cast"], out _));
        Assert.IsFalse(DemoWorkspaceOptions.TryParse([DemoWorkspaceCommand.Name, "--password", " "], out _));
        Assert.IsFalse(DemoWorkspaceOptions.TryParse([DemoWorkspaceCommand.Name, "--mystery", "x"], out _));
        Assert.IsFalse(DemoWorkspaceOptions.TryParse([DemoWorkspaceCommand.Name, "--house", "open"], out _));
        Assert.IsFalse(DemoWorkspaceOptions.TryParse(["platform-admin"], out _));
    }
}
