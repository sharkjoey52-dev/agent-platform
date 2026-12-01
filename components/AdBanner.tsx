// A side banner space. Leave AD_CODE empty until an ad network is approved.
// When you have one, paste its snippet into AD_CODE (it's rendered as HTML).
const AD_CODE = "";

export default function AdBanner() {
  return (
    <aside className="fixed right-4 top-24 z-10 hidden w-40 xl:block">
      <div className="overflow-hidden rounded-xl border border-line bg-surface p-3 text-center">
        {AD_CODE ? (
          <div dangerouslySetInnerHTML={{ __html: AD_CODE }} />
        ) : (
          <>
            <p className="text-2xl">💡</p>
            <p className="mt-2 text-sm font-medium">Enjoying AgentHub?</p>
            <p className="mt-1 text-xs text-muted">
              Your feedback shapes what we build next.
            </p>
            <a
              href="/connectors"
              className="mt-3 inline-block rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-xs transition hover:border-accent"
            >
              Explore
            </a>
          </>
        )}
      </div>
    </aside>
  );
}
