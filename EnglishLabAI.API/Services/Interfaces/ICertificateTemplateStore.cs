namespace EnglishLabAI.Services.Interfaces;

public sealed class CertificateTemplateTextConfig
{
    public const string DefaultHeadingEn = "CERTIFICATE OF COMPLETION";
    public const string DefaultHeadingVi = "CHỨNG NHẬN HOÀN THÀNH KHÓA HỌC";
    public const string DefaultIntroText = "Trân trọng chứng nhận học viên";
    public const string DefaultCompletionText = "Đã hoàn thành xuất sắc chương trình đào tạo trực tuyến của khóa học";
    public const string DefaultSignerName = "TS. Lê Quang Huy";
    public const string DefaultSignerTitle = "GIÁM ĐỐC ĐÀO TẠO · ENGLISH LAB AI";

    public string HeadingEn { get; set; } = DefaultHeadingEn;
    public string HeadingVi { get; set; } = DefaultHeadingVi;
    public string IntroText { get; set; } = DefaultIntroText;
    public string CompletionText { get; set; } = DefaultCompletionText;
    public string SignerName { get; set; } = DefaultSignerName;
    public string SignerTitle { get; set; } = DefaultSignerTitle;
    public bool ShowQrCode { get; set; } = true;

    public static CertificateTemplateTextConfig CreateDefault() => new()
    {
        HeadingEn = DefaultHeadingEn,
        HeadingVi = DefaultHeadingVi,
        IntroText = DefaultIntroText,
        CompletionText = DefaultCompletionText,
        SignerName = DefaultSignerName,
        SignerTitle = DefaultSignerTitle,
        ShowQrCode = true
    };
}

public interface ICertificateTemplateStore
{
    CertificateTemplateTextConfig GetDefaultTemplate();

    Task<(CertificateTemplateTextConfig Config, bool HasCourseOverride)> GetForCourseAsync(
        int courseId,
        CancellationToken cancellationToken = default);

    Task<Dictionary<int, (CertificateTemplateTextConfig Config, bool HasCourseOverride)>> GetForCoursesAsync(
        IEnumerable<int> courseIds,
        CancellationToken cancellationToken = default);

    Task<CertificateTemplateTextConfig> SaveForCourseAsync(
        int courseId,
        CertificateTemplateTextConfig config,
        CancellationToken cancellationToken = default);

    Task<CertificateTemplateTextConfig> ResetForCourseAsync(
        int courseId,
        CancellationToken cancellationToken = default);

    Task CloneCourseConfigAsync(
        int sourceCourseId,
        int targetCourseId,
        CancellationToken cancellationToken = default);
}
