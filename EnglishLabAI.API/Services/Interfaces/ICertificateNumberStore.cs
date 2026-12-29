namespace EnglishLabAI.Services.Interfaces;

public sealed class CertificateNumberRecord
{
    public int CertificateId { get; set; }
    public int CourseId { get; set; }
    public int SequenceNumber { get; set; }
    public string CertificateNumber { get; set; } = string.Empty;
    public DateTime AssignedAt { get; set; }
}

public sealed record CertificateSeedEntry(
    int CertificateId,
    int CourseId,
    DateTime IssuedAt);

public sealed record NextCertificateNumberPreview(
    int NextSequenceNumber,
    string NextCertificateNumber);

public interface ICertificateNumberStore
{
    string FormatNumber(int sequenceNumber);

    Task EnsureBackfillAsync(
        IReadOnlyList<CertificateSeedEntry> existingCertificates,
        CancellationToken cancellationToken = default);

    Task<CertificateNumberRecord> AssignNextAsync(
        int certificateId,
        int courseId,
        bool forceNew = false,
        CancellationToken cancellationToken = default);

    Task<CertificateNumberRecord?> GetByCertificateIdAsync(
        int certificateId,
        CancellationToken cancellationToken = default);

    Task<Dictionary<int, CertificateNumberRecord>> GetByCertificateIdsAsync(
        IEnumerable<int> certificateIds,
        CancellationToken cancellationToken = default);

    Task<HashSet<int>> FindCertificateIdsMatchingAsync(
        string searchTerm,
        CancellationToken cancellationToken = default);

    Task<NextCertificateNumberPreview> GetNextPreviewAsync(
        CancellationToken cancellationToken = default);
}
