using System.Text.Json;
using EnglishLabAI.Data;
using EnglishLabAI.DTOs.Evaluation;
using EnglishLabAI.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace EnglishLabAI.Services.Implementations;

public sealed class AcademicEvaluationService : IAcademicEvaluationService
{
    private readonly ApplicationDbContext _dbContext;
    private readonly IExamSessionConfigService _examSessionConfigService;
    private readonly ICourseGradingConfigStore _gradingConfigStore;

    public AcademicEvaluationService(
        ApplicationDbContext dbContext,
        IExamSessionConfigService examSessionConfigService,
        ICourseGradingConfigStore gradingConfigStore)
    {
        _dbContext = dbContext;
        _examSessionConfigService = examSessionConfigService;
        _gradingConfigStore = gradingConfigStore;
    }

    public async Task<AcademicEvaluationSummaryDto?> EvaluateSingleAsync(
        int userId,
        int courseId,
        CancellationToken cancellationToken = default)
    {
        var map = await EvaluateForPairsAsync([(userId, courseId)], cancellationToken);
        return map.TryGetValue((userId, courseId), out var item) ? item : null;
    }

    public async Task<Dictionary<int, AcademicEvaluationSummaryDto>> EvaluateForStudentCoursesAsync(
        int userId,
        IEnumerable<int> courseIds,
        CancellationToken cancellationToken = default)
    {
        var distinctCourseIds = courseIds.Distinct().ToList();
        var result = new Dictionary<int, AcademicEvaluationSummaryDto>(distinctCourseIds.Count);
        if (distinctCourseIds.Count == 0)
        {
            return result;
        }

        var map = await EvaluateForPairsAsync(distinctCourseIds.Select(cid => (userId, cid)), cancellationToken);
        foreach (var cid in distinctCourseIds)
        {
            if (map.TryGetValue((userId, cid), out var evaluation))
            {
                result[cid] = evaluation;
            }
        }

        return result;
    }

    public async Task<Dictionary<int, AcademicEvaluationSummaryDto>> EvaluateForCourseStudentsAsync(
        int courseId,
        IEnumerable<int> userIds,
        CancellationToken cancellationToken = default)
    {
        var distinctUserIds = userIds.Distinct().ToList();
        var result = new Dictionary<int, AcademicEvaluationSummaryDto>(distinctUserIds.Count);
        if (distinctUserIds.Count == 0)
        {
            return result;
        }

        var map = await EvaluateForPairsAsync(distinctUserIds.Select(uid => (uid, courseId)), cancellationToken);
        foreach (var uid in distinctUserIds)
        {
            if (map.TryGetValue((uid, courseId), out var evaluation))
            {
                result[uid] = evaluation;
            }
        }

        return result;
    }

    public async Task<Dictionary<(int UserId, int CourseId), AcademicEvaluationSummaryDto>> EvaluateForPairsAsync(
        IEnumerable<(int UserId, int CourseId)> pairs,
        CancellationToken cancellationToken = default)
    {
        var distinctPairs = pairs.Distinct().ToList();
        var result = new Dictionary<(int UserId, int CourseId), AcademicEvaluationSummaryDto>(distinctPairs.Count);
        if (distinctPairs.Count == 0)
        {
            return result;
        }

        var userIds = distinctPairs.Select(p => p.UserId).Distinct().ToList();
        var courseIds = distinctPairs.Select(p => p.CourseId).Distinct().ToList();

        var courses = await _dbContext.Courses
            .AsNoTracking()
            .Where(c => courseIds.Contains(c.CourseId))
            .Select(c => new
            {
                c.CourseId,
                c.MinCompletionPercent,
                c.RequireFinalQuizPass,
                c.CertificateEnabled
            })
            .ToDictionaryAsync(c => c.CourseId, cancellationToken);

        var gradingConfigs = await _gradingConfigStore.GetForCoursesAsync(courseIds, cancellationToken);

        var activeLessons = await _dbContext.Lessons
            .AsNoTracking()
            .Where(l => l.IsActive &&
                        l.IsCountedForProgress &&
                        l.Section.IsActive &&
                        courseIds.Contains(l.Section.CourseId))
            .Select(l => new { CourseId = l.Section.CourseId, l.LessonId })
            .ToListAsync(cancellationToken);

        var activeLessonIdsByCourse = activeLessons
            .GroupBy(l => l.CourseId)
            .ToDictionary(g => g.Key, g => g.Select(x => x.LessonId).ToHashSet());

        var enrollments = await _dbContext.Enrollments
            .AsNoTracking()
            .Where(e => userIds.Contains(e.UserId) && courseIds.Contains(e.CourseId))
            .OrderByDescending(e => e.ActivatedAt ?? e.CreatedAt)
            .Select(e => new { e.UserId, e.CourseId, e.RequiredQuizIdsSnapshot })
            .ToListAsync(cancellationToken);

        var snapshotByPair = enrollments
            .GroupBy(e => (e.UserId, e.CourseId))
            .ToDictionary(g => g.Key, g => g.First().RequiredQuizIdsSnapshot);

        var progresses = await _dbContext.LearningProgresses
            .AsNoTracking()
            .Where(lp => userIds.Contains(lp.UserId) &&
                         courseIds.Contains(lp.Lesson.Section.CourseId) &&
                         lp.Lesson.IsCountedForProgress)
            .Select(lp => new
            {
                lp.UserId,
                CourseId = lp.Lesson.Section.CourseId,
                lp.LessonId,
                lp.Status
            })
            .ToListAsync(cancellationToken);

        var progressByPair = progresses
            .GroupBy(p => (p.UserId, p.CourseId))
            .ToDictionary(g => g.Key, g => g.ToList());

        var publishedQuizzes = await _dbContext.Quizzes
            .AsNoTracking()
            .Where(q => courseIds.Contains(q.CourseId) && q.Status == "Published")
            .OrderBy(q => q.QuizId)
            .Select(q => new
            {
                q.QuizId,
                q.CourseId,
                q.Title,
                q.PassScore,
                q.IsRequiredForCertificate,
                q.ShowAnswersAfterSubmit
            })
            .ToListAsync(cancellationToken);

        var examConfigs = await _examSessionConfigService.GetManyAsync(
            publishedQuizzes.Select(q => (q.QuizId, q.IsRequiredForCertificate, q.ShowAnswersAfterSubmit)),
            cancellationToken);

        var quizzesByCourse = publishedQuizzes
            .GroupBy(q => q.CourseId)
            .ToDictionary(g => g.Key, g => g.ToList());

        var quizIds = publishedQuizzes.Select(q => q.QuizId).ToList();
        var submittedAttempts = quizIds.Count == 0
            ? new List<AttemptScoreSnapshot>()
            : await _dbContext.QuizAttempts
                .AsNoTracking()
                .Where(a => userIds.Contains(a.UserId) &&
                            quizIds.Contains(a.QuizId) &&
                            a.Status == "Submitted")
                .Select(a => new AttemptScoreSnapshot(a.UserId, a.QuizId, a.ScorePercent, a.ResultStatus))
                .ToListAsync(cancellationToken);

        var attemptsByUserQuiz = submittedAttempts
            .GroupBy(a => (a.UserId, a.QuizId))
            .ToDictionary(g => g.Key, g => g.ToList());

        foreach (var pair in distinctPairs)
        {
            if (!courses.TryGetValue(pair.CourseId, out var course))
            {
                continue;
            }

            var config = gradingConfigs.TryGetValue(pair.CourseId, out var cfg)
                ? cfg
                : CourseGradingConfigDto.CreateDefault();

            var minCompletionPercent = Math.Clamp(course.MinCompletionPercent, 1, 100);
            var activeCourseLessonIds = activeLessonIdsByCourse.GetValueOrDefault(pair.CourseId) ?? [];
            var userProgressList = progressByPair.GetValueOrDefault(pair) ?? [];

            int totalLessons;
            int completedLessons;
            if (userProgressList.Count > 0)
            {
                var trackedIds = userProgressList.Select(p => p.LessonId).Union(activeCourseLessonIds).ToHashSet();
                totalLessons = trackedIds.Count;
                completedLessons = userProgressList
                    .Where(p => trackedIds.Contains(p.LessonId) &&
                                string.Equals(p.Status, "Completed", StringComparison.OrdinalIgnoreCase))
                    .Select(p => p.LessonId)
                    .Distinct()
                    .Count();
            }
            else
            {
                totalLessons = activeCourseLessonIds.Count;
                completedLessons = 0;
            }

            var lessonProgressPercent = totalLessons > 0
                ? Math.Round((decimal)completedLessons * 100m / totalLessons, 1, MidpointRounding.AwayFromZero)
                : 0m;
            var isLessonsCompleted = totalLessons > 0 && completedLessons * 100 >= totalLessons * minCompletionPercent;

            // Phân loại đề thi theo quy chế: Thi quá trình (Progress/Midterm) và Thi cuối khóa (Final)
            var courseQuizzes = quizzesByCourse.GetValueOrDefault(pair.CourseId) ?? [];
            var processQuizIds = new List<int>();
            var finalQuizIds = new List<int>();

            foreach (var q in courseQuizzes)
            {
                var eCfg = examConfigs.TryGetValue(q.QuizId, out var foundCfg)
                    ? foundCfg
                    : ExamSessionConfig.CreateDefault(q.IsRequiredForCertificate, q.ShowAnswersAfterSubmit);

                if (string.Equals(eCfg.AssessmentType, ExamAssessmentTypes.Progress, StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(eCfg.AssessmentType, ExamAssessmentTypes.Midterm, StringComparison.OrdinalIgnoreCase))
                {
                    processQuizIds.Add(q.QuizId);
                }
                else if (string.Equals(eCfg.AssessmentType, ExamAssessmentTypes.Final, StringComparison.OrdinalIgnoreCase))
                {
                    finalQuizIds.Add(q.QuizId);
                }
            }

            // Tương thích khóa cũ chưa gắn nhãn Progress/Final: dùng bài bắt buộc chứng chỉ làm bài đánh giá cuối khóa
            if (processQuizIds.Count == 0 && finalQuizIds.Count == 0 && courseQuizzes.Count > 0)
            {
                var fallbackRequiredIds = courseQuizzes
                    .Where(q => q.IsRequiredForCertificate)
                    .Select(q => q.QuizId)
                    .ToList();
                if (fallbackRequiredIds.Count > 0)
                {
                    finalQuizIds.AddRange(fallbackRequiredIds);
                }
            }

            decimal? processExamAverage = null;
            var processCompletedCount = 0;
            if (processQuizIds.Count > 0)
            {
                decimal sumProcess = 0m;
                foreach (var qid in processQuizIds)
                {
                    if (attemptsByUserQuiz.TryGetValue((pair.UserId, qid), out var qAttempts) && qAttempts.Count > 0)
                    {
                        processCompletedCount++;
                        sumProcess += qAttempts.Max(a => a.ScorePercent);
                    }
                }

                processExamAverage = Math.Round(sumProcess / processQuizIds.Count, 1, MidpointRounding.AwayFromZero);
            }

            decimal? finalExamScore = null;
            var finalCompletedCount = 0;
            if (finalQuizIds.Count > 0)
            {
                decimal sumFinal = 0m;
                foreach (var qid in finalQuizIds)
                {
                    if (attemptsByUserQuiz.TryGetValue((pair.UserId, qid), out var qAttempts) && qAttempts.Count > 0)
                    {
                        finalCompletedCount++;
                        sumFinal += qAttempts.Max(a => a.ScorePercent);
                    }
                }

                finalExamScore = Math.Round(sumFinal / finalQuizIds.Count, 1, MidpointRounding.AwayFromZero);
            }

            // Tự động chuẩn hóa trọng số về 100% dựa trên các thành phần hiện có của khóa học
            var rawProgressW = totalLessons > 0 ? config.ProgressWeightPercent : 0;
            var rawProcessW = processQuizIds.Count > 0 ? config.ProcessExamWeightPercent : 0;
            var rawFinalW = finalQuizIds.Count > 0 ? config.FinalExamWeightPercent : 0;
            var totalRawW = rawProgressW + rawProcessW + rawFinalW;

            decimal effProgressW = 0m;
            decimal effProcessW = 0m;
            decimal effFinalW = 0m;
            decimal finalScore = 0m;

            if (totalRawW > 0)
            {
                effProgressW = Math.Round(rawProgressW * 100m / totalRawW, 1, MidpointRounding.AwayFromZero);
                effProcessW = Math.Round(rawProcessW * 100m / totalRawW, 1, MidpointRounding.AwayFromZero);
                effFinalW = Math.Round(rawFinalW * 100m / totalRawW, 1, MidpointRounding.AwayFromZero);

                var weightedSum =
                    (lessonProgressPercent * rawProgressW) +
                    ((processExamAverage ?? 0m) * rawProcessW) +
                    ((finalExamScore ?? 0m) * rawFinalW);

                finalScore = Math.Clamp(
                    Math.Round(weightedSum / totalRawW, 1, MidpointRounding.AwayFromZero),
                    0m,
                    100m);
            }

            // Xét điều kiện bài kiểm tra bắt buộc (đồng bộ 100% với CertificateService)
            snapshotByPair.TryGetValue(pair, out var snapshotJson);
            var (passedRequiredQuizzes, totalRequiredQuizzes, isAllRequiredQuizzesPassed, unpassedTitles) =
                EvaluateRequiredQuizzes(
                    course.RequireFinalQuizPass,
                    snapshotJson,
                    courseQuizzes.Select(q => (q.QuizId, q.Title, q.IsRequiredForCertificate)).ToList(),
                    pair.UserId,
                    attemptsByUserQuiz);

            var scale = GradingScales.Normalize(config.GradingScale);
            var scaleLabel = GradingScales.GetLabel(scale);
            var scaleMaxScore = GradingScales.GetMaxScore(scale);
            var scaledFinalScore = GradingScales.ConvertFromPercent(finalScore, scale);
            var formattedFinalScore = GradingScales.FormatScaledScore(scaledFinalScore, scale);

            var (gradeLetter, gradeLabel, gradeDisplay) = ClassifyGrade(scaledFinalScore, scale, config);
            var meetsPassingScore = scaledFinalScore >= config.GradeDMinScore;
            var isGraduated = isLessonsCompleted && isAllRequiredQuizzesPassed && meetsPassingScore;

            var missing = new List<string>();
            if (totalLessons == 0)
            {
                missing.Add("Khóa học chưa có bài học tính tiến độ.");
            }
            else if (!isLessonsCompleted)
            {
                missing.Add($"Cần hoàn thành tối thiểu {minCompletionPercent}% bài học (hiện tại {completedLessons}/{totalLessons} bài — {lessonProgressPercent:0.#}%).");
            }

            if (!isAllRequiredQuizzesPassed)
            {
                if (unpassedTitles.Count > 0)
                {
                    var preview = string.Join(", ", unpassedTitles.Take(2));
                    var more = unpassedTitles.Count > 2 ? $" và {unpassedTitles.Count - 2} bài khác" : string.Empty;
                    missing.Add($"Chưa đạt bài kiểm tra bắt buộc ({passedRequiredQuizzes}/{totalRequiredQuizzes}): {preview}{more}.");
                }
                else
                {
                    missing.Add($"Chưa đạt bài kiểm tra bắt buộc ({passedRequiredQuizzes}/{totalRequiredQuizzes}).");
                }
            }

            if (!meetsPassingScore)
            {
                var requiredThresholdText = GradingScales.FormatScaledScore(config.GradeDMinScore, scale);
                missing.Add($"Điểm tổng kết cần đạt tối thiểu {requiredThresholdText} theo {scaleLabel} để xét Đạt (hiện tại {formattedFinalScore}).");
            }

            string graduationStatus;
            string graduationStatusLabel;
            if (isGraduated)
            {
                graduationStatus = GraduationStatuses.Graduated;
                graduationStatusLabel = "Đã tốt nghiệp";
            }
            else if (isLessonsCompleted)
            {
                graduationStatus = GraduationStatuses.NotPassed;
                graduationStatusLabel = "Chưa đạt tốt nghiệp";
            }
            else
            {
                graduationStatus = GraduationStatuses.InProgress;
                graduationStatusLabel = "Đang học";
            }

            result[pair] = new AcademicEvaluationSummaryDto
            {
                CourseId = pair.CourseId,
                UserId = pair.UserId,
                GradingScale = scale,
                GradingScaleLabel = scaleLabel,
                FinalScore = finalScore,
                ScaledFinalScore = scaledFinalScore,
                ScaleMaxScore = scaleMaxScore,
                FormattedFinalScore = formattedFinalScore,
                GradeLetter = gradeLetter,
                GradeLabel = gradeLabel,
                GradeDisplay = gradeDisplay,
                OfficialGradeLetter = isGraduated ? gradeLetter : null,
                GraduationStatus = graduationStatus,
                GraduationStatusLabel = graduationStatusLabel,
                IsGraduated = isGraduated,
                LessonProgressPercent = lessonProgressPercent,
                CompletedLessons = completedLessons,
                TotalLessons = totalLessons,
                MinCompletionPercent = minCompletionPercent,
                IsLessonsCompleted = isLessonsCompleted,
                ProcessExamAverageScore = processExamAverage,
                ProcessExamCount = processQuizIds.Count,
                ProcessExamCompletedCount = processCompletedCount,
                FinalExamScore = finalExamScore,
                FinalExamCount = finalQuizIds.Count,
                FinalExamCompletedCount = finalCompletedCount,
                EffectiveProgressWeight = effProgressW,
                EffectiveProcessWeight = effProcessW,
                EffectiveFinalWeight = effFinalW,
                PassedRequiredQuizzes = passedRequiredQuizzes,
                TotalRequiredQuizzes = totalRequiredQuizzes,
                IsAllRequiredQuizzesPassed = isAllRequiredQuizzesPassed,
                ShowGradeOnCertificate = config.ShowGradeOnCertificate,
                MissingRequirements = missing,
                GradingConfig = config
            };
        }

        return result;
    }

    private static (string Letter, string Label, string Display) ClassifyGrade(
        decimal scaledScore,
        string scale,
        CourseGradingConfigDto config)
    {
        var normalizedScale = GradingScales.Normalize(scale);

        if (string.Equals(normalizedScale, GradingScales.PassFail, StringComparison.OrdinalIgnoreCase))
        {
            return scaledScore >= config.GradeDMinScore
                ? ("PASS", "Đạt", "Đạt hoàn thành")
                : ("FAIL", "Chưa đạt", "Chưa đạt");
        }

        string letter;
        string label;
        if (scaledScore >= config.GradeAMinScore)
        {
            letter = "A";
            label = "Xuất sắc";
        }
        else if (scaledScore >= config.GradeBMinScore)
        {
            letter = "B";
            label = "Giỏi";
        }
        else if (scaledScore >= config.GradeCMinScore)
        {
            letter = "C";
            label = "Khá";
        }
        else if (scaledScore >= config.GradeDMinScore)
        {
            letter = "D";
            label = "Trung bình";
        }
        else
        {
            letter = "F";
            label = "Chưa đạt";
        }

        var display = normalizedScale switch
        {
            GradingScales.IeltsBand => $"Band {scaledScore:0.0} · {label}",
            GradingScales.Toeic990 => $"{scaledScore:0}/990 · {label}",
            _ => $"{label} (Loại {letter})"
        };

        return (letter, label, display);
    }

    private static (int PassedCount, int TotalCount, bool AllPassed, List<string> UnpassedTitles) EvaluateRequiredQuizzes(
        bool requireFinalQuizPass,
        string? snapshotJson,
        List<(int QuizId, string Title, bool IsRequiredForCertificate)> publishedQuizzes,
        int userId,
        Dictionary<(int UserId, int QuizId), List<AttemptScoreSnapshot>> attemptsByUserQuiz)
    {
        if (!requireFinalQuizPass || publishedQuizzes.Count == 0)
        {
            return (0, 0, true, []);
        }

        var publishedById = publishedQuizzes.ToDictionary(q => q.QuizId);
        var snapshotIds = ParseSnapshotIds(snapshotJson)
            .Where(publishedById.ContainsKey)
            .Distinct()
            .ToList();

        var flaggedIds = publishedQuizzes
            .Where(q => q.IsRequiredForCertificate)
            .Select(q => q.QuizId)
            .ToList();

        var targets = snapshotIds.Count > 0
            ? snapshotIds
            : (flaggedIds.Count > 0 ? flaggedIds : publishedQuizzes.Select(q => q.QuizId).ToList());

        var unpassedTitles = new List<string>();
        var passedCount = 0;

        foreach (var qid in targets)
        {
            var passed = false;
            if (attemptsByUserQuiz.TryGetValue((userId, qid), out var list) && list.Count > 0)
            {
                passed = list.Any(a =>
                    string.Equals(a.ResultStatus, "Passed", StringComparison.OrdinalIgnoreCase));
            }

            if (passed)
            {
                passedCount++;
            }
            else
            {
                unpassedTitles.Add(publishedById[qid].Title);
            }
        }

        if (snapshotIds.Count > 0 || flaggedIds.Count > 0)
        {
            return (passedCount, targets.Count, passedCount >= targets.Count, unpassedTitles);
        }

        var passedAny = passedCount > 0;
        return (passedAny ? 1 : 0, 1, passedAny, passedAny ? [] : unpassedTitles);
    }

    private sealed record AttemptScoreSnapshot(int UserId, int QuizId, decimal ScorePercent, string? ResultStatus);

    private static List<int> ParseSnapshotIds(string? snapshotJson)
    {
        if (string.IsNullOrWhiteSpace(snapshotJson))
        {
            return [];
        }

        try
        {
            var parsed = JsonSerializer.Deserialize<List<int>>(snapshotJson);
            return parsed?.Where(id => id > 0).Distinct().ToList() ?? [];
        }
        catch
        {
            return [];
        }
    }
}
