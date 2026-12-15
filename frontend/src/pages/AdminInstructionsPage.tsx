import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";

export function AdminInstructionsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Mid-Atlantic Masters Results App" />
      <SectionCard title="Instructions">
        <ol className="list-decimal pl-6 space-y-3 text-sm leading-relaxed">
        <li>
          Click the <strong>Upload Race Results</strong> page to upload the raw results provided to you by
          the mountain. The mountain will give you a file ending in <code>.NATFis</code>; rename it to{" "}
          <code>.xml</code> before uploading.
        </li>
        <li>
          Click the <strong>Generate Result PDFs</strong> page. This produces the 5 PDF reports you need to
          print for the awards ceremony. The "Results by Class" PDF reports the number of medals needed.
        </li>
        <li>
          Use <strong>Update Members File</strong> to refresh the members list (CSV from Admin Ski Racing).
        </li>
        <li>
          Use <strong>Update Season Schedule</strong> to add, remove, or change races for upcoming seasons.
        </li>
        <li>
          Use <strong>Update Award Winners</strong> to record each season's Iron Man, Most Improved, and Team
          Champion winners. Winners can only be added there, not edited or removed.
        </li>
        </ol>
      </SectionCard>
    </div>
  );
}
