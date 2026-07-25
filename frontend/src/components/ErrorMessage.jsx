function ErrorMessage({ error }) {
  return (
    <section className="error-card" role="alert">
      <h2>Audit failed</h2>
      <p>{error?.message || 'The audit could not be completed.'}</p>
    </section>
  );
}

export default ErrorMessage;
