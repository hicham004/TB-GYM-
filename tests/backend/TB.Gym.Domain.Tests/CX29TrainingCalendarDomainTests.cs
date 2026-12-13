using System.Text;
using TB.Gym.Modules.Clients;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's CX29a (NOT-037, the lead's calls L409 and L410): `TrainingCalendarFile` 1.0, fixed reference
/// files. One weekly "Training · TB Gym" event an hour long from the time picked, on the chosen days Monday first with no
/// end, its first event on the first chosen weekday after the house's today, a 30-minute alarm, and the house's zone with
/// its changes of offset as the platform's zone data give them; CRLF lines folded at 75 octets, never inside a character.
/// </summary>
[TestClass]
public sealed class CX29TrainingCalendarDomainTests
{
    private static readonly Guid Profile = Guid.Parse("7c3e2a90-0000-0000-0000-00000000c291");

    /// <summary>Thursday 17 December 2026, 10:15 in Beirut.</summary>
    private static readonly DateTimeOffset Made = new(2026, 12, 17, 8, 15, 0, TimeSpan.Zero);

    private static readonly DateOnly Thursday = new(2026, 12, 17);

    private static readonly DayOfWeek[] TuesdayThursdaySaturday = [DayOfWeek.Saturday, DayOfWeek.Tuesday, DayOfWeek.Thursday];

    /// <summary>
    /// Asia/Beirut, Tuesday, Thursday and Saturday at 18:30, made on Thursday 17 December 2026: Lebanon changes at midnight
    /// on the last Sundays of March and October, written in the offset it changes from.
    /// </summary>
    private const string BeirutReference =
        "BEGIN:VCALENDAR\r\n" +
        "VERSION:2.0\r\n" +
        "PRODID:-//TB Gym//Training calendar 1.0//EN\r\n" +
        "CALSCALE:GREGORIAN\r\n" +
        "METHOD:PUBLISH\r\n" +
        "BEGIN:VTIMEZONE\r\n" +
        "TZID:Asia/Beirut\r\n" +
        "BEGIN:STANDARD\r\n" +
        "DTSTART:20261025T000000\r\n" +
        "RDATE:20271031T000000\r\n" +
        "RDATE:20281029T000000\r\n" +
        "TZOFFSETFROM:+0300\r\n" +
        "TZOFFSETTO:+0200\r\n" +
        "END:STANDARD\r\n" +
        "BEGIN:DAYLIGHT\r\n" +
        "DTSTART:20270328T000000\r\n" +
        "RDATE:20280326T000000\r\n" +
        "TZOFFSETFROM:+0200\r\n" +
        "TZOFFSETTO:+0300\r\n" +
        "END:DAYLIGHT\r\n" +
        "END:VTIMEZONE\r\n" +
        "BEGIN:VEVENT\r\n" +
        "UID:8d75111f58e74e119d994ac16ce7c7d7\r\n" +
        "DTSTAMP:20261217T081500Z\r\n" +
        "DTSTART;TZID=Asia/Beirut:20261219T183000\r\n" +
        "DTEND;TZID=Asia/Beirut:20261219T193000\r\n" +
        "RRULE:FREQ=WEEKLY;BYDAY=TU,TH,SA\r\n" +
        "SUMMARY:Training · TB Gym\r\n" +
        "BEGIN:VALARM\r\n" +
        "ACTION:DISPLAY\r\n" +
        "TRIGGER:-PT30M\r\n" +
        "DESCRIPTION:Training · TB Gym\r\n" +
        "END:VALARM\r\n" +
        "END:VEVENT\r\n" +
        "END:VCALENDAR\r\n";

    [TestMethod]
    public void CX29TheRuleIsNamedAndVersioned()
    {
        Assert.AreEqual(("TrainingCalendarFile", "1.0"), (TrainingCalendarFile.Key, TrainingCalendarFile.Version));
        Assert.AreEqual(("Training · TB Gym", 60, 30), (TrainingCalendarFile.Title, TrainingCalendarFile.EventMinutes, TrainingCalendarFile.AlarmMinutesBefore));
    }

    [TestMethod]
    public void CX29BeirutOnTuesdayThursdayAndSaturdayAtSixThirtyEqualsTheReferenceFile()
    {
        var first = TrainingCalendarFile.FirstDay(TuesdayThursdaySaturday, Thursday);
        Assert.AreEqual(new DateOnly(2026, 12, 19), first, "The first chosen weekday after Thursday is Saturday.");

        var file = TrainingCalendarFile.Write(new TrainingCalendarInput(
            TuesdayThursdaySaturday, new TimeOnly(18, 30), first, "Asia/Beirut", Profile, Made));

        Assert.AreEqual(BeirutReference, file);
    }

    [TestMethod]
    public void CX29DubaiNeverChangesSoItsZoneHasOneStandardPart()
    {
        var days = new[] { DayOfWeek.Monday, DayOfWeek.Wednesday };
        var first = TrainingCalendarFile.FirstDay(days, Thursday);
        var file = TrainingCalendarFile.Write(new TrainingCalendarInput(
            days, new TimeOnly(7, 0), first, "Asia/Dubai", Guid.Parse("7c3e2a90-0000-0000-0000-00000000c292"), Made));

        Assert.AreEqual(new DateOnly(2026, 12, 21), first);
        StringAssert.Contains(
            file,
            "BEGIN:VTIMEZONE\r\nTZID:Asia/Dubai\r\nBEGIN:STANDARD\r\nDTSTART:19700101T000000\r\n" +
            "TZOFFSETFROM:+0400\r\nTZOFFSETTO:+0400\r\nEND:STANDARD\r\nEND:VTIMEZONE\r\n");
        Assert.AreEqual(1, Count(file, "BEGIN:STANDARD"));
        Assert.AreEqual(0, Count(file, "BEGIN:DAYLIGHT"));
        StringAssert.Contains(file, "UID:79c7bfd6fb8041933280efe175eda5c7\r\n");
        StringAssert.Contains(file, "DTSTART;TZID=Asia/Dubai:20261221T070000\r\nDTEND;TZID=Asia/Dubai:20261221T080000\r\n");
        StringAssert.Contains(file, "RRULE:FREQ=WEEKLY;BYDAY=MO,WE\r\n");
    }

    [TestMethod]
    public void CX29TheFirstEventIsTheFirstChosenWeekdayAfterTodayAndTomorrowWithEveryDay()
    {
        // A chosen day that is today: the next chosen day, so a trainee who has just trained hears of the next session.
        Assert.AreEqual(new DateOnly(2026, 12, 19), TrainingCalendarFile.FirstDay(TuesdayThursdaySaturday, Thursday));
        Assert.AreEqual(new DateOnly(2026, 12, 22), TrainingCalendarFile.FirstDay(TuesdayThursdaySaturday, new DateOnly(2026, 12, 19)));
        Assert.AreEqual(new DateOnly(2026, 12, 21), TrainingCalendarFile.FirstDay([DayOfWeek.Thursday, DayOfWeek.Monday], Thursday));
        Assert.AreEqual(new DateOnly(2026, 12, 24), TrainingCalendarFile.FirstDay([DayOfWeek.Thursday], Thursday), "Only today: a week on.");
        Assert.AreEqual(new DateOnly(2026, 12, 18), TrainingCalendarFile.FirstDay(Enum.GetValues<DayOfWeek>(), Thursday));
        Assert.ThrowsExactly<ArgumentException>(() => TrainingCalendarFile.FirstDay([], Thursday));
    }

    [TestMethod]
    public void CX29SundayIsWrittenLastWithMondayFirst()
    {
        var days = new[] { DayOfWeek.Sunday, DayOfWeek.Wednesday, DayOfWeek.Monday };
        var file = Beirut(days, new TimeOnly(9, 0), TrainingCalendarFile.FirstDay(days, Thursday));

        StringAssert.Contains(file, "RRULE:FREQ=WEEKLY;BYDAY=MO,WE,SU\r\n");
        StringAssert.Contains(file, "DTSTART;TZID=Asia/Beirut:20261220T090000\r\n", "Sunday 20 December comes first.");
    }

    [TestMethod]
    public void CX29AnEventLateInTheEveningEndsTheNextDay()
    {
        var file = Beirut(TuesdayThursdaySaturday, new TimeOnly(23, 30), new DateOnly(2026, 12, 19));

        StringAssert.Contains(file, "DTSTART;TZID=Asia/Beirut:20261219T233000\r\nDTEND;TZID=Asia/Beirut:20261220T003000\r\n");
    }

    [TestMethod]
    public void CX29EveryLineEndsWithCrlfAndALongLineFoldsAtSeventyFiveOctetsNeverInsideACharacter()
    {
        var file = BeirutReference;
        Assert.IsTrue(file.EndsWith("\r\n", StringComparison.Ordinal));
        Assert.AreEqual(-1, file.Replace("\r\n", string.Empty, StringComparison.Ordinal).IndexOfAny(['\r', '\n']), "No bare line end.");

        // 74 octets, then the two of "·": the dot goes whole to the next line, after its one space.
        var dotted = new string('x', 74) + "·y";
        Assert.AreEqual(new string('x', 74) + "\r\n ·y", TrainingCalendarFile.Fold(dotted));

        // Exactly 75 octets stays one line; a long one becomes parts of 75 octets at most, each after the first opening with
        // one space, and unfolding gives the line back.
        Assert.AreEqual(new string('a', 75), TrainingCalendarFile.Fold(new string('a', 75)));
        var line = "DESCRIPTION:" + string.Concat(Enumerable.Repeat("Training · TB Gym, ", 12));
        var folded = TrainingCalendarFile.Fold(line);
        var parts = folded.Split("\r\n");
        Assert.IsGreaterThan(2, parts.Length);
        Assert.IsTrue(parts.All(part => Encoding.UTF8.GetByteCount(part) <= 75), "Every part is 75 octets at most.");
        Assert.IsTrue(parts.Skip(1).All(part => part.StartsWith(' ')), "Every later part opens with one space.");
        Assert.AreEqual(line, folded.Replace("\r\n ", string.Empty, StringComparison.Ordinal));
    }

    [TestMethod]
    public void CX29TheEscaperWritesACommaASemicolonABackslashAndALineBreakAsRfc5545Asks()
    {
        Assert.AreEqual(@"a\,b\;c\\d\ne", TrainingCalendarFile.EscapeText("a,b;c\\d\ne"));
        Assert.AreEqual("Training · TB Gym", TrainingCalendarFile.EscapeText(TrainingCalendarFile.Title));
    }

    [TestMethod]
    public void CX29TheUidIsTheSameForTheSameChoiceAndChangesWithTheProfileTheDaysOrTheTime()
    {
        var first = new DateOnly(2026, 12, 19);
        var uid = Uid(Beirut(TuesdayThursdaySaturday, new TimeOnly(18, 30), first));

        Assert.AreEqual("8d75111f58e74e119d994ac16ce7c7d7", uid);
        Assert.AreEqual(uid, Uid(Beirut([DayOfWeek.Thursday, DayOfWeek.Saturday, DayOfWeek.Tuesday], new TimeOnly(18, 30), first)));
        Assert.AreEqual(uid, Uid(TrainingCalendarFile.Write(new TrainingCalendarInput(
            TuesdayThursdaySaturday, new TimeOnly(18, 30), first, "Asia/Beirut", Profile, Made.AddDays(3)))));
        Assert.AreNotEqual(uid, Uid(TrainingCalendarFile.Write(new TrainingCalendarInput(
            TuesdayThursdaySaturday, new TimeOnly(18, 30), first, "Asia/Beirut", Guid.NewGuid(), Made))));
        Assert.AreNotEqual(uid, Uid(Beirut([DayOfWeek.Tuesday, DayOfWeek.Saturday], new TimeOnly(18, 30), first)));
        Assert.AreNotEqual(uid, Uid(Beirut(TuesdayThursdaySaturday, new TimeOnly(18, 0), first)));
    }

    [TestMethod]
    public void CX29TheStampIsTheInstantTheFileIsMadeInUtc()
    {
        var file = TrainingCalendarFile.Write(new TrainingCalendarInput(
            TuesdayThursdaySaturday,
            new TimeOnly(18, 30),
            new DateOnly(2026, 12, 19),
            "Asia/Beirut",
            Profile,
            new DateTimeOffset(2026, 12, 18, 1, 5, 9, TimeSpan.FromHours(2))));

        StringAssert.Contains(file, "DTSTAMP:20261217T230509Z\r\n");
    }

    [TestMethod]
    public void CX29TheTimeIsReadOnlyAsHoursAndMinutesFromMidnightToOneMinuteBefore()
    {
        foreach (var (text, time) in new[] { ("18:30", new TimeOnly(18, 30)), ("00:00", TimeOnly.MinValue), ("23:59", new TimeOnly(23, 59)) })
        {
            Assert.IsTrue(TrainingCalendarFile.TryReadTime(text, out var read), text);
            Assert.AreEqual(time, read, text);
        }

        foreach (var text in new[] { null, string.Empty, "25:00", "24:00", "18:60", "18.30", "6pm", "8:30", "18:30:00", " 18:30", "١٨:٣٠" })
        {
            Assert.IsFalse(TrainingCalendarFile.TryReadTime(text, out _), text ?? "missing");
        }
    }

    [TestMethod]
    public void CX29AFirstDayThatIsNotAChosenWeekdayIsRefused()
    {
        Assert.ThrowsExactly<ArgumentException>(() => Beirut(TuesdayThursdaySaturday, new TimeOnly(18, 30), Thursday.AddDays(1)));
        Assert.ThrowsExactly<ArgumentException>(() => Beirut([], new TimeOnly(18, 30), Thursday));
    }

    private static string Beirut(IReadOnlyCollection<DayOfWeek> days, TimeOnly time, DateOnly first) =>
        TrainingCalendarFile.Write(new TrainingCalendarInput(days, time, first, "Asia/Beirut", Profile, Made));

    private static string Uid(string file) =>
        file.Split("\r\n").Single(line => line.StartsWith("UID:", StringComparison.Ordinal))["UID:".Length..];

    private static int Count(string text, string part) =>
        (text.Length - text.Replace(part, string.Empty, StringComparison.Ordinal).Length) / part.Length;
}
