const paths = {
  download: 'M12 3v13m-5-5 5 5 5-5M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4',
};

export function Icon({ name, size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"
      fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  );
}

export function Brand() {
  return (
    <div className="brand">
      <svg viewBox="0 0 36 36" width="36" height="36" aria-hidden="true">
        <path d="m1 23 17 8 17-8v5l-17 8-17-8Zm0-9 17 8 17-8v5l-17 8-17-8Z" fill="currentColor" />
        <path d="m1 9 17-8 17 8-17 8Z" fill="var(--lime)" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      </svg>
      Parallel
    </div>
  );
}
