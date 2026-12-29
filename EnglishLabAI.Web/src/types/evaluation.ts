export type GraduationStatus = "Graduated" | "InProgress" | "NotPassed";
export type GradeLetter = "A" | "B" | "C" | "D" | "F" | "PASS" | "FAIL";
export type GradingScale = "Scale100" | "Scale10" | "IeltsBand" | "Toeic990" | "PassFail";
export type CourseGradeFilter =
  | "A"
  | "B"
  | "C"
  | "D"
  | "GRADUATED"
  | "IN_PROGRESS"
  | "NOT_PASSED";

export interface CourseGradingConfig {
  gradingScale: GradingScale | string;
  progressWeightPercent: number;
  processExamWeightPercent: number;
  finalExamWeightPercent: number;
  gradeAMinScore: number;
  gradeBMinScore: number;
  gradeCMinScore: number;
  gradeDMinScore: number;
  showGradeOnCertificate: boolean;
}

export interface AcademicEvaluationSummary {
  courseId: number;
  userId: number;
  gradingScale: GradingScale | string;
  gradingScaleLabel: string;
  finalScore: number;
  scaledFinalScore: number;
  scaleMaxScore: number;
  formattedFinalScore: string;
  gradeLetter: GradeLetter | string;
  gradeLabel: string;
  gradeDisplay: string;
  officialGradeLetter: string | null;
  graduationStatus: GraduationStatus | string;
  graduationStatusLabel: string;
  isGraduated: boolean;
  lessonProgressPercent: number;
  completedLessons: number;
  totalLessons: number;
  minCompletionPercent: number;
  isLessonsCompleted: boolean;
  processExamAverageScore: number | null;
  processExamCount: number;
  processExamCompletedCount: number;
  finalExamScore: number | null;
  finalExamCount: number;
  finalExamCompletedCount: number;
  effectiveProgressWeight: number;
  effectiveProcessWeight: number;
  effectiveFinalWeight: number;
  passedRequiredQuizzes: number;
  totalRequiredQuizzes: number;
  isAllRequiredQuizzesPassed: boolean;
  showGradeOnCertificate: boolean;
  missingRequirements: string[];
  gradingConfig: CourseGradingConfig;
}
