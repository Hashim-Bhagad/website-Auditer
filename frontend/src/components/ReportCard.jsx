function ReportCard({ report }) {
  const metrics = report?.metrics || {};
  const insights = report?.insights || {};
  const openGraph = insights.openGraph || {};
  const security = insights.security || {};
  const missingAltCount = metrics.imagesMissingAlt ?? report.imagesMissingAlt ?? 0;
  const brokenImageCount = metrics.brokenImages ?? report.brokenImages ?? 0;
  const imageIssueCount = metrics.imageDetails?.issues?.length ?? 0;

  return (
    <section className="report-card">
      <div className="report-header">
        <h2>{metrics.title || report.title || 'Untitled page'}</h2>
        <p className="meta">
          HTTP {report.httpStatus || report.status || '—'} · {report.responseTimeMs || '—'}ms
        </p>
      </div>

      {report.warning ? (
        <div className="warning-banner" role="status">
          {report.warning}
        </div>
      ) : null}

      <div className="metrics-grid">
        <div>
          <h3>What visitors will see</h3>
          <ul>
            <li><strong>Page title:</strong> {metrics.title || report.title || 'No title was found.'}</li>
            <li><strong>Page summary:</strong> {metrics.metaDescription || report.metaDescription || 'No short summary is currently set.'}</li>
            <li><strong>Main heading:</strong> {metrics.h1Count ?? report.h1Count ?? 0} heading{(metrics.h1Count ?? report.h1Count ?? 0) === 1 ? '' : 's'} found on the page.</li>
            <li><strong>Image accessibility:</strong> {missingAltCount} image{missingAltCount === 1 ? '' : 's'} missing alt text and {brokenImageCount} likely broken image{brokenImageCount === 1 ? '' : 's'}.</li>
            {imageIssueCount ? (
              <li>
                <strong>Specific image issues:</strong>
                <ul>
                  {metrics.imageDetails.issues.map((item, index) => (
                    <li key={`${item.src || 'unknown'}-${index}`}>
                      {item.issue === 'missing alt text'
                        ? 'Missing alt text for'
                        : item.issue === 'missing src'
                          ? 'Missing src for'
                          : item.issue === 'broken image'
                            ? 'Likely broken image for'
                            : 'Data URL image'} {item.src ? `image: ${item.src}` : 'an image element'}.
                    </li>
                  ))}
                </ul>
              </li>
            ) : (
              <li>No obvious image accessibility issues were detected.</li>
            )}
            <li><strong>Visible page content:</strong> about {metrics.wordCount ?? report.wordCount ?? 0} words worth of readable text.</li>
          </ul>
        </div>
        <div>
          <h3>What helps SEO and sharing</h3>
          <ul>
            <li><strong>Social preview title:</strong> {openGraph.title ? 'A social preview title is set.' : 'No social preview title is available.'}</li>
            <li><strong>Social preview description:</strong> {openGraph.description ? 'A social preview description is set.' : 'No social preview description is set.'}</li>
            <li><strong>Social preview image:</strong> {openGraph.image ? 'A preview image is available.' : 'No preview image is currently defined.'}</li>
            <li><strong>Title length:</strong> {insights.titleLengthOk === true ? 'This title looks about the right length for search results.' : insights.titleLengthOk === false ? 'This title may be too short or too long for search results.' : 'Title length could not be evaluated.'}</li>
            <li><strong>Heading structure:</strong> {insights.multipleH1s ? 'This page uses more than one main heading, which can dilute the main topic.' : 'The page uses a simple heading structure.'}</li>
            <li><strong>Canonical link:</strong> {insights.canonical ? 'A preferred page URL is defined.' : 'No canonical URL was found.'}</li>
            <li><strong>Search indexing instructions:</strong> {insights.noIndex ? 'This page asks search engines not to index it.' : 'No index-blocking instruction was detected.'}</li>
            <li><strong>Structured data:</strong> {insights.schema ? `${insights.schema} structured data block(s) were found.` : 'No structured data was detected.'}</li>
            <li><strong>Security notes:</strong> {security.missing?.length === 0 ? 'The page is sending the main security headers.' : 'Some security headers are missing, which can affect trust and protection.'}</li>
            <li><strong>Extra technical hints:</strong> {insights.techLeaks?.length ? insights.techLeaks.join(', ') : 'No obvious technical leaks were detected.'}</li>
          </ul>
        </div>
      </div>
    </section>
  );
}

export default ReportCard;
