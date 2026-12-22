import { CircleCheck, Circle, ShieldCheck } from "lucide-react";

interface VerificationProps {
  verificationProgress: number;
  verificationItems: { label: string; done: boolean }[];
}

export function VerificationCard({ verificationProgress, verificationItems }: VerificationProps) {
  return (
    <div className="borrower-verify-card">
      <div className="borrower-verify-header">
        <h2 className="borrower-verify-title flex items-center gap-2">
          <ShieldCheck size={20} className="text-primary" />
          Verification status
        </h2>
        <span
          className={`borrower-verify-pct ${
            verificationProgress === 100 ? "borrower-verify-pct--done" : "borrower-verify-pct--pending"
          }`}
        >
          {verificationProgress}% Complete
        </span>
      </div>

      <div
        className="borrower-verify-track"
        role="progressbar"
        aria-valuenow={verificationProgress}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Profile ${verificationProgress}% complete`}
      >
        <div className="borrower-verify-fill" style={{ width: `${verificationProgress}%` }} />
      </div>

      <div className="borrower-verify-chips">
        {verificationItems.map((item) => (
          <span
            key={item.label}
            className={`borrower-verify-chip ${
              item.done ? "borrower-verify-chip--done" : "borrower-verify-chip--pending"
            }`}
          >
            {item.done ? (
              <CircleCheck size={14} aria-label="Complete" />
            ) : (
              <Circle size={14} aria-label="Incomplete" />
            )}{" "}
            {item.label}
          </span>
        ))}
      </div>

      {verificationProgress < 100 && (
        <a href="/dashboard/borrower/profile" className="borrower-verify-cta">
          Complete Profile →
        </a>
      )}
    </div>
  );
}
