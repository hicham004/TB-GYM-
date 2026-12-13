using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace TB.Gym.Modules.Clients;

/// <summary>
/// What one calendar file is made from (NOT-037): the weekdays the trainee chose, the time they picked, the first day an
/// event falls on, the house's zone by its IANA name, the profile the file is for and the instant it is made.
/// </summary>
public sealed record TrainingCalendarInput(
    IReadOnlyCollection<DayOfWeek> Days,
    TimeOnly Time,
    DateOnly FirstDay,
    string TimeZoneId,
    Guid ClientProfileId,
    DateTimeOffset MadeAtUtc);

/// <summary>
/// `TrainingCalendarFile` 1.0 (NOT-037, the trainee fix plan's CX29a, the coachless plan's 3.9 "Chosen days"): a
/// trainee's chosen days as one weekly "Training · TB Gym" event in an RFC 5545 file their own calendar keeps. The event
/// lasts an hour from the time picked, repeats on the chosen days with no end and rings 30 minutes before; its times are
/// the house's zone's, with that zone's <c>VTIMEZONE</c> as RFC 5545 asks for each <c>TZID</c>. It holds the title alone
/// (the lead's call L409): no address, program, session or name, and its <c>UID</c> is a hash that names nobody. Pure:
/// it reads BCL types only and never the clock; TB Gym sends nothing and keeps nothing (NOT-035 stands).
/// </summary>
public static class TrainingCalendarFile
{
    public const string Key = "TrainingCalendarFile";

    public const string Version = "1.0";

    /// <summary>The product's name as the file writes it, so a rename of the placeholder name changes it in one place.</summary>
    public const string ProductName = "TB Gym";

    public const string Title = "Training · " + ProductName;

    public const string FileName = "training.ics";

    public const string ContentType = "text/calendar; charset=utf-8";

    /// <summary>The query field that carries the time, and the words of its refusal (the lead's call L411).</summary>
    public const string TimeField = "at";

    public const string TimeMessage = "Pick a time, such as 18:30.";

    /// <summary>The refusal while the profile keeps no weekday: a count or "Not sure yet" names none (CLI-032).</summary>
    public const string DaysNeededCode = "training_days_needed";

    public const string DaysNeededMessage = "Choose your training days on Me first.";

    /// <summary>The file's address, as a plain link opens it (the trainee fix plan's CX29b1).</summary>
    public const string RoutePath = "/api/client-profile/me/training-calendar";

    /// <summary>
    /// The query field a plain link names its workspace in, since a link cannot send the <c>X-Tenant-Id</c> header; read
    /// on this route's GET alone, and verified as the header is (NOT-037).
    /// </summary>
    public const string LinkTenantField = "tenantId";

    public const int EventMinutes = 60;

    public const int AlarmMinutesBefore = 30;

    /// <summary>How far past the first day the zone's changes of offset are written.</summary>
    public const int ZoneMonthsAhead = 24;

    /// <summary>RFC 5545's longest line, in octets, before it is folded.</summary>
    public const int LineOctets = 75;

    private const string LocalFormat = "yyyyMMdd'T'HHmmss";

    /// <summary>The onset written for a zone part that holds no change: the zone's offset as it stands.</summary>
    private static readonly DateTime NoChangeOnset = new(1970, 1, 1, 0, 0, 0, DateTimeKind.Unspecified);

    /// <summary>
    /// The time a trainee picked, as the address carries it: exactly <c>HH:mm</c>, from 00:00 to 23:59. Anything else
    /// (missing, "25:00", "18.30", "6pm", "8:30") is refused.
    /// </summary>
    public static bool TryReadTime(string? text, out TimeOnly time)
    {
        time = default;
        if (text is not { Length: 5 } ||
            text[2] != ':' ||
            !char.IsAsciiDigit(text[0]) || !char.IsAsciiDigit(text[1]) ||
            !char.IsAsciiDigit(text[3]) || !char.IsAsciiDigit(text[4]))
        {
            return false;
        }

        var hour = ((text[0] - '0') * 10) + (text[1] - '0');
        var minute = ((text[3] - '0') * 10) + (text[4] - '0');
        if (hour > 23 || minute > 59)
        {
            return false;
        }

        time = new TimeOnly(hour, minute);
        return true;
    }

    /// <summary>
    /// The first day an event falls on: the first chosen weekday after the house's today (the lead's call L410), so a
    /// trainee who has just trained is reminded of the next session; with every day chosen, tomorrow.
    /// </summary>
    public static DateOnly FirstDay(IReadOnlyCollection<DayOfWeek> days, DateOnly today)
    {
        var bits = TraineeAnswersRule.ToBits(days);
        if (bits == 0)
        {
            throw new ArgumentException("A calendar file needs one weekday at least.", nameof(days));
        }

        for (var ahead = 1; ; ahead++)
        {
            var day = today.AddDays(ahead);
            if ((bits & (1 << (int)day.DayOfWeek)) != 0)
            {
                return day;
            }
        }
    }

    /// <summary>The whole file: CRLF line ends, each line folded at <see cref="LineOctets"/> octets.</summary>
    public static string Write(TrainingCalendarInput input)
    {
        ArgumentNullException.ThrowIfNull(input);
        var days = TraineeAnswersRule.FromBits(TraineeAnswersRule.ToBits(input.Days));
        if (days.Count == 0)
        {
            throw new ArgumentException("A calendar file needs one weekday at least.", nameof(input));
        }

        if (!days.Contains(input.FirstDay.DayOfWeek))
        {
            throw new ArgumentException("The first day must be one of the chosen weekdays.", nameof(input));
        }

        var zone = TimeZoneInfo.FindSystemTimeZoneById(input.TimeZoneId);
        var byDay = string.Join(',', days.Select(Abbreviation));
        var start = input.FirstDay.ToDateTime(input.Time);
        var lines = new List<string>
        {
            "BEGIN:VCALENDAR",
            "VERSION:2.0",
            $"PRODID:-//{ProductName}//Training calendar {Version}//EN",
            "CALSCALE:GREGORIAN",
            "METHOD:PUBLISH",
        };
        lines.AddRange(TimeZoneLines(zone, input.TimeZoneId, input.FirstDay));
        lines.AddRange(
        [
            "BEGIN:VEVENT",
            $"UID:{Uid(input.ClientProfileId, byDay, input.Time)}",
            $"DTSTAMP:{input.MadeAtUtc.UtcDateTime.ToString(LocalFormat, CultureInfo.InvariantCulture)}Z",
            $"DTSTART;TZID={input.TimeZoneId}:{Local(start)}",
            $"DTEND;TZID={input.TimeZoneId}:{Local(start.AddMinutes(EventMinutes))}",
            $"RRULE:FREQ=WEEKLY;BYDAY={byDay}",
            $"SUMMARY:{EscapeText(Title)}",
            "BEGIN:VALARM",
            "ACTION:DISPLAY",
            $"TRIGGER:-PT{AlarmMinutesBefore}M",
            $"DESCRIPTION:{EscapeText(Title)}",
            "END:VALARM",
            "END:VEVENT",
            "END:VCALENDAR",
        ]);

        var file = new StringBuilder();
        foreach (var line in lines)
        {
            file.Append(Fold(line)).Append("\r\n");
        }

        return file.ToString();
    }

    /// <summary>RFC 5545's text escaping: a backslash, a semicolon and a comma escaped, a line break written as \n.</summary>
    public static string EscapeText(string text)
    {
        ArgumentNullException.ThrowIfNull(text);
        return text
            .Replace("\\", "\\\\", StringComparison.Ordinal)
            .Replace(";", "\\;", StringComparison.Ordinal)
            .Replace(",", "\\,", StringComparison.Ordinal)
            .Replace("\r\n", "\\n", StringComparison.Ordinal)
            .Replace("\n", "\\n", StringComparison.Ordinal)
            .Replace("\r", "\\n", StringComparison.Ordinal);
    }

    /// <summary>
    /// One content line folded as RFC 5545 asks: no part longer than <see cref="LineOctets"/> octets in UTF-8, each part
    /// after the first starting with one space, and never a break inside a character.
    /// </summary>
    public static string Fold(string line)
    {
        ArgumentNullException.ThrowIfNull(line);
        var folded = new StringBuilder(line.Length + 8);
        var octets = 0;
        foreach (var rune in line.EnumerateRunes())
        {
            var size = rune.Utf8SequenceLength;
            if (octets + size > LineOctets)
            {
                folded.Append("\r\n ");
                octets = 1;
            }

            folded.Append(rune.ToString());
            octets += size;
        }

        return folded.ToString();
    }

    /// <summary>
    /// The first 32 hex characters of the SHA-256 of the profile's id, the days and the time: the same file again for the
    /// same choice, and a new event when any of them changes. It names nobody.
    /// </summary>
    private static string Uid(Guid clientProfileId, string byDay, TimeOnly time)
    {
        var source = string.Create(
            CultureInfo.InvariantCulture,
            $"{clientProfileId:D}|{byDay}|{time.ToString("HH:mm", CultureInfo.InvariantCulture)}");
        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(source)))[..32];
    }

    private static string Abbreviation(DayOfWeek day) => day switch
    {
        DayOfWeek.Monday => "MO",
        DayOfWeek.Tuesday => "TU",
        DayOfWeek.Wednesday => "WE",
        DayOfWeek.Thursday => "TH",
        DayOfWeek.Friday => "FR",
        DayOfWeek.Saturday => "SA",
        DayOfWeek.Sunday => "SU",
        _ => throw new ArgumentOutOfRangeException(nameof(day), day, "A day of the week the rule does not know."),
    };

    private static string Local(DateTime local) => local.ToString(LocalFormat, CultureInfo.InvariantCulture);

    /// <summary>
    /// The zone's <c>VTIMEZONE</c>: its changes of offset from the last one before the first day to
    /// <see cref="ZoneMonthsAhead"/> months after it, grouped into one <c>STANDARD</c> or <c>DAYLIGHT</c> part per kind
    /// of change, the first change its <c>DTSTART</c> and each later one an <c>RDATE</c>. A zone with no change a year
    /// before the first day writes its offset as it stands first; a zone that never changes writes that part alone.
    /// </summary>
    private static IEnumerable<string> TimeZoneLines(TimeZoneInfo zone, string timeZoneId, DateOnly firstDay)
    {
        var firstDayUtc = firstDay.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
        var from = firstDayUtc.AddYears(-1);
        var changes = Changes(zone, from, firstDayUtc.AddMonths(ZoneMonthsAhead));
        var lastBefore = changes.FindLastIndex(change => change.InstantUtc < firstDayUtc);
        var kept = new List<ZoneChange>();
        if (lastBefore < 0)
        {
            var offset = zone.GetUtcOffset(from);
            kept.Add(new ZoneChange(from, NoChangeOnset, offset, offset, zone.IsDaylightSavingTime(from)));
            kept.AddRange(changes);
        }
        else
        {
            kept.AddRange(changes.Skip(lastBefore));
        }

        yield return "BEGIN:VTIMEZONE";
        yield return $"TZID:{timeZoneId}";
        foreach (var part in kept.GroupBy(change => (change.Daylight, change.From, change.To)))
        {
            var kind = part.Key.Daylight ? "DAYLIGHT" : "STANDARD";
            yield return $"BEGIN:{kind}";
            yield return $"DTSTART:{Local(part.First().OnsetLocal)}";
            foreach (var later in part.Skip(1))
            {
                yield return $"RDATE:{Local(later.OnsetLocal)}";
            }

            yield return $"TZOFFSETFROM:{Offset(part.Key.From)}";
            yield return $"TZOFFSETTO:{Offset(part.Key.To)}";
            yield return $"END:{kind}";
        }

        yield return "END:VTIMEZONE";
    }

    /// <summary>
    /// Every change of the zone's offset in [<paramref name="fromUtc"/>, <paramref name="untilUtc"/>], found with
    /// <see cref="TimeZoneInfo.GetUtcOffset(DateTime)"/> day by day and then to the minute, so the platform's zone data
    /// give the same instants on Windows and Linux whatever form their rules take. Each onset is the local time just
    /// before the change, in the offset it changes from, as RFC 5545 writes it.
    /// </summary>
    private static List<ZoneChange> Changes(TimeZoneInfo zone, DateTime fromUtc, DateTime untilUtc)
    {
        var changes = new List<ZoneChange>();
        var previous = fromUtc;
        var previousOffset = zone.GetUtcOffset(previous);
        for (var day = fromUtc.AddDays(1); day <= untilUtc; day = day.AddDays(1))
        {
            var offset = zone.GetUtcOffset(day);
            if (offset != previousOffset)
            {
                // The first minute after the previous day's midnight that reads the new offset.
                var (before, after) = (0, (int)(day - previous).TotalMinutes);
                while (after - before > 1)
                {
                    var middle = (before + after) / 2;
                    if (zone.GetUtcOffset(previous.AddMinutes(middle)) == previousOffset)
                    {
                        before = middle;
                    }
                    else
                    {
                        after = middle;
                    }
                }

                var instant = previous.AddMinutes(after);
                changes.Add(new ZoneChange(
                    instant,
                    DateTime.SpecifyKind(instant + previousOffset, DateTimeKind.Unspecified),
                    previousOffset,
                    offset,
                    zone.IsDaylightSavingTime(instant)));
            }

            previous = day;
            previousOffset = offset;
        }

        return changes;
    }

    /// <summary>An offset as RFC 5545 writes it: a sign, hours and minutes, and seconds only when there are any.</summary>
    private static string Offset(TimeSpan offset)
    {
        var sign = offset < TimeSpan.Zero ? '-' : '+';
        var whole = offset.Duration();
        var text = string.Create(CultureInfo.InvariantCulture, $"{sign}{whole.Hours:00}{whole.Minutes:00}");
        return whole.Seconds == 0 ? text : string.Create(CultureInfo.InvariantCulture, $"{text}{whole.Seconds:00}");
    }

    private sealed record ZoneChange(DateTime InstantUtc, DateTime OnsetLocal, TimeSpan From, TimeSpan To, bool Daylight);
}
