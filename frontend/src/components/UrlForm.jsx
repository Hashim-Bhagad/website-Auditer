function UrlForm({ value, onChange, onSubmit, loading }) {
  return (
    <form className="audit-form" onSubmit={onSubmit}>
      <label className="sr-only" htmlFor="audit-url">Website URL</label>
      <input
        id="audit-url"
        name="url"
        type="url"
        placeholder="https://example.com"
        value={value}
        onChange={onChange}
        disabled={loading}
        required
      />
      <button type="submit" disabled={loading}>
        {loading ? 'Auditing…' : 'Audit site'}
      </button>
    </form>
  );
}

export default UrlForm;
