import { notFound } from "next/navigation";
import { dashboard, range, uuid } from "../../../lib/metrics";
import { Metrics } from "../../dashboard/widgets";

export const dynamic = "force-dynamic";
export default async function PublicPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const id = uuid.safeParse((await params).id);
  if (!id.success) notFound();
  const data = await dashboard({ publicId: id.data }, range());
  if (!data) notFound();
  return (
    <div className="dashboard">
      <div className="heading">
        <div>
          <p className="eyebrow">Public repository statistics</p>
          <h1>{data.names[0]}</h1>
        </div>
      </div>
      <Metrics data={data} publicView />
      <section className="panel">
        <h2>Embeddable badge</h2>
        <p>
          <a href={`/api/public/${id.data}/badge.svg`}>
            Open the 30-day views badge
          </a>{" "}
          and use its URL in your README.
        </p>
      </section>
    </div>
  );
}
