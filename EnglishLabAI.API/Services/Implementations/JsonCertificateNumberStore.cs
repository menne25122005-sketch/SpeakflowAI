using System.Globalization;
using System.Text;
using System.Text.Json;
using EnglishLabAI.Services.Interfaces;

namespace EnglishLabAI.Services.Implementations;

public sealed class JsonCertificateNumberStore : ICertificateNumberStore
{
    private static readonly JsonSerializerOptions SerializerOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        WriteIndented = true
    };

    private readonly string _filePath;
    private readonly SemaphoreSlim _mutex = new(1, 1);
    private readonly ILogger<JsonCertificateNumberStore> _logger;

    public JsonCertificateNumberStore(
        IHostEnvironment environment,
        ILogger<JsonCertificateNumberStore> logger)
    {
        _filePath = Path.Combine(environment.ContentRootPath, "App_Data", "certificate-numbers.json");
        _logger = logger;
    }

    public string FormatNumber(int sequenceNumber)
    {
        var safe = Math.Max(1, sequenceNumber);
        return safe.ToString("D6", CultureInfo.InvariantCulture);
    }

    public async Task EnsureBackfillAsync(
        IReadOnlyList<CertificateSeedEntry> existingCertificates,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var document = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var changed = false;

            if (existingCertificates.Count > 0)
            {
                var ordered = existingCertificates
                    .OrderBy(c => c.IssuedAt)
                    .ThenBy(c => c.CertificateId)
                    .ToList();

                foreach (var entry in ordered)
                {
                    var key = entry.CertificateId.ToString(CultureInfo.InvariantCulture);
                    if (document.Assignments.TryGetValue(key, out var existing) &&
                        existing is not null &&
                        existing.SequenceNumber > 0)
                    {
                        if (string.IsNullOrWhiteSpace(existing.CertificateNumber))
                        {
                            existing.CertificateNumber = FormatNumber(existing.SequenceNumber);
                            changed = true;
                        }

                        if (existing.SequenceNumber > document.LastSequenceNumber)
                        {
                            document.LastSequenceNumber = existing.SequenceNumber;
                            changed = true;
                        }

                        continue;
                    }

                    document.LastSequenceNumber++;
                    document.Assignments[key] = new CertificateNumberRecord
                    {
                        CertificateId = entry.CertificateId,
                        CourseId = entry.CourseId,
                        SequenceNumber = document.LastSequenceNumber,
                        CertificateNumber = FormatNumber(document.LastSequenceNumber),
                        AssignedAt = DateTime.SpecifyKind(entry.IssuedAt, DateTimeKind.Utc)
                    };
                    changed = true;
                }
            }

            if (changed)
            {
                await SaveUnlockedAsync(document, cancellationToken);
            }
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<CertificateNumberRecord> AssignNextAsync(
        int certificateId,
        int courseId,
        bool forceNew = false,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var document = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var key = certificateId.ToString(CultureInfo.InvariantCulture);

            if (!forceNew &&
                document.Assignments.TryGetValue(key, out var existing) &&
                existing is not null &&
                existing.SequenceNumber > 0)
            {
                if (string.IsNullOrWhiteSpace(existing.CertificateNumber))
                {
                    existing.CertificateNumber = FormatNumber(existing.SequenceNumber);
                    await SaveUnlockedAsync(document, cancellationToken);
                }

                return CloneRecord(existing);
            }

            var maxExisting = document.Assignments.Values.Count > 0
                ? document.Assignments.Values.Max(v => v.SequenceNumber)
                : 0;
            var nextSeq = Math.Max(document.LastSequenceNumber, maxExisting) + 1;

            document.LastSequenceNumber = nextSeq;
            var assigned = new CertificateNumberRecord
            {
                CertificateId = certificateId,
                CourseId = courseId,
                SequenceNumber = nextSeq,
                CertificateNumber = FormatNumber(nextSeq),
                AssignedAt = DateTime.UtcNow
            };
            document.Assignments[key] = assigned;

            await SaveUnlockedAsync(document, cancellationToken);
            return CloneRecord(assigned);
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<CertificateNumberRecord?> GetByCertificateIdAsync(
        int certificateId,
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var document = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var key = certificateId.ToString(CultureInfo.InvariantCulture);
            return document.Assignments.TryGetValue(key, out var record) && record is not null
                ? CloneRecord(record)
                : null;
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<Dictionary<int, CertificateNumberRecord>> GetByCertificateIdsAsync(
        IEnumerable<int> certificateIds,
        CancellationToken cancellationToken = default)
    {
        var ids = certificateIds.Distinct().ToList();
        var result = new Dictionary<int, CertificateNumberRecord>(ids.Count);
        if (ids.Count == 0)
        {
            return result;
        }

        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var document = await LoadOrInitializeUnlockedAsync(cancellationToken);
            foreach (var id in ids)
            {
                var key = id.ToString(CultureInfo.InvariantCulture);
                if (document.Assignments.TryGetValue(key, out var record) && record is not null)
                {
                    result[id] = CloneRecord(record);
                }
            }

            return result;
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<HashSet<int>> FindCertificateIdsMatchingAsync(
        string searchTerm,
        CancellationToken cancellationToken = default)
    {
        var matched = new HashSet<int>();
        if (string.IsNullOrWhiteSpace(searchTerm))
        {
            return matched;
        }

        var normalized = searchTerm.Trim();
        // Loại bỏ tiền tố người dùng có thể gõ như "Số", "No.", "#"
        var compact = normalized
            .Replace("Số", string.Empty, StringComparison.OrdinalIgnoreCase)
            .Replace("So", string.Empty, StringComparison.OrdinalIgnoreCase)
            .Replace("No.", string.Empty, StringComparison.OrdinalIgnoreCase)
            .Replace("#", string.Empty, StringComparison.Ordinal)
            .Replace(":", string.Empty, StringComparison.Ordinal)
            .Trim();

        if (string.IsNullOrWhiteSpace(compact))
        {
            return matched;
        }

        var parsedInt = int.TryParse(compact, NumberStyles.Integer, CultureInfo.InvariantCulture, out var numericValue)
            ? (int?)numericValue
            : null;

        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var document = await LoadOrInitializeUnlockedAsync(cancellationToken);
            foreach (var record in document.Assignments.Values)
            {
                if (record is null) continue;

                var numberText = string.IsNullOrWhiteSpace(record.CertificateNumber)
                    ? FormatNumber(record.SequenceNumber)
                    : record.CertificateNumber;

                if (numberText.Contains(compact, StringComparison.OrdinalIgnoreCase) ||
                    (parsedInt.HasValue && record.SequenceNumber == parsedInt.Value))
                {
                    matched.Add(record.CertificateId);
                }
            }

            return matched;
        }
        finally
        {
            _mutex.Release();
        }
    }

    public async Task<NextCertificateNumberPreview> GetNextPreviewAsync(
        CancellationToken cancellationToken = default)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            var document = await LoadOrInitializeUnlockedAsync(cancellationToken);
            var maxExisting = document.Assignments.Values.Count > 0
                ? document.Assignments.Values.Max(v => v.SequenceNumber)
                : 0;
            var nextSeq = Math.Max(document.LastSequenceNumber, maxExisting) + 1;
            return new NextCertificateNumberPreview(nextSeq, FormatNumber(nextSeq));
        }
        finally
        {
            _mutex.Release();
        }
    }

    private async Task<CertificateNumbersDocument> LoadOrInitializeUnlockedAsync(CancellationToken ct)
    {
        if (!File.Exists(_filePath))
        {
            var initial = new CertificateNumbersDocument();
            await SaveUnlockedAsync(initial, ct);
            return initial;
        }

        try
        {
            var json = await File.ReadAllTextAsync(_filePath, Encoding.UTF8, ct);
            var parsed = JsonSerializer.Deserialize<CertificateNumbersDocument>(json, SerializerOptions);
            if (parsed is null)
            {
                var fallback = new CertificateNumbersDocument();
                await SaveUnlockedAsync(fallback, ct);
                return fallback;
            }

            parsed.Assignments ??= new Dictionary<string, CertificateNumberRecord>(StringComparer.Ordinal);
            return parsed;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể đọc tệp {FilePath}, khởi tạo lại bộ đếm số chứng chỉ.", _filePath);
            var fallback = new CertificateNumbersDocument();
            await SaveUnlockedAsync(fallback, ct);
            return fallback;
        }
    }

    private async Task SaveUnlockedAsync(CertificateNumbersDocument document, CancellationToken ct)
    {
        var directory = Path.GetDirectoryName(_filePath);
        if (!string.IsNullOrWhiteSpace(directory))
        {
            Directory.CreateDirectory(directory);
        }

        var json = JsonSerializer.Serialize(document, SerializerOptions);
        var tempPath = $"{_filePath}.tmp";
        await File.WriteAllTextAsync(tempPath, json, Encoding.UTF8, ct);
        File.Move(tempPath, _filePath, overwrite: true);
    }

    private static CertificateNumberRecord CloneRecord(CertificateNumberRecord source) => new()
    {
        CertificateId = source.CertificateId,
        CourseId = source.CourseId,
        SequenceNumber = source.SequenceNumber,
        CertificateNumber = source.CertificateNumber,
        AssignedAt = source.AssignedAt
    };

    private sealed class CertificateNumbersDocument
    {
        public int LastSequenceNumber { get; set; }
        public Dictionary<string, CertificateNumberRecord> Assignments { get; set; } = new(StringComparer.Ordinal);
    }
}
