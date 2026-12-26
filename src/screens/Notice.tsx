export function Notice({ title, help }: { title: string; help: string }) {
  return (
    <main className="screen">
      <div className="intro">
        <h1>{title}</h1>
        <p>{help}</p>
      </div>
    </main>
  );
}
