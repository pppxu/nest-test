export default function CardTitle({
  title,
  subtitle,
}: {
  title: string;
  subtitle: string;
}) {
  return (
    <div>
      <div style={{ fontSize: 15, fontWeight: 600 }}>{title}</div>
      <div
        style={{
          marginTop: 2,
          color: 'var(--c-muted)',
          fontSize: 12,
          fontWeight: 400,
        }}
      >
        {subtitle}
      </div>
    </div>
  );
}
