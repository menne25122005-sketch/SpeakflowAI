import { BrandMascot } from "./BrandMascot";

interface MascotPreloaderProps {
  label?: string;
  fullScreen?: boolean;
  canvasClass?: "bg-app-canvas" | "bg-student-canvas" | "bg-auth-canvas";
}

export function MascotPreloader({
  label = "Đang tải English Lab AI...",
  fullScreen = false,
  canvasClass = "bg-student-canvas",
}: MascotPreloaderProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={
        fullScreen
          ? `${canvasClass} fixed inset-0 z-50 flex flex-col items-center justify-center px-4 text-center`
          : "flex min-h-[45vh] w-full flex-col items-center justify-center px-4 py-10 text-center"
      }
    >
      <BrandMascot
        className={
          fullScreen
            ? "animate-mascot-float h-32 w-32 sm:h-36 sm:w-36"
            : "animate-mascot-float h-24 w-24 sm:h-28 sm:w-28"
        }
        alt="Mascot English Lab AI đang tải"
      />
      <div className="mt-4 h-1 w-36 overflow-hidden rounded-full bg-slate-200/90">
        <div className="animate-preloader-bar h-full w-1/2 rounded-full bg-blue-700" />
      </div>
      <p className="mt-3 text-sm font-medium text-slate-700">{label}</p>
    </div>
  );
}
