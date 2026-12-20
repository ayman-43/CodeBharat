import React from "react";

export function TaskBoard({ tasks }: { tasks: { id: number; title: string }[] }) {
  return (
    <section>
      <h2>Tasks</h2>
      <ul>
        {tasks.map((t) => (
          <li key={t.id}>{t.title}</li>
        ))}
      </ul>
    </section>
  );
}
