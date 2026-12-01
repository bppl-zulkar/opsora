import Link from "next/link";
import { getTaskAccess, ownTaskFilter } from "@/lib/task-access";
import { formatWorkStatus } from "@/lib/format";
import { format } from "date-fns";
const columns = [
  { key: "assigned", label: "Assigned", statuses: ["assigned"] },
  {
    key: "wip",
    label: "Work in Progress",
    statuses: [
      "accepted",
      "in_progress",
      "rework_required",
      "reopened",
    ],
  },
  { key: "on_hold", label: "On hold", statuses: ["on_hold"] },
  {
    key: "completed",
    label: "Completed",
    statuses: ["pending_verification", "completed", "closed"],
  },
];

const VISIBLE_TASK_LIMIT = 10;

type BoardTask = {
  id: string;
  reference: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  progress_percentage: number;
  current_deadline: string;
  owner: unknown;
};

function TaskCard({ task }: { task: BoardTask }) {
  const owner =
    (task.owner as { full_name?: string })?.full_name ?? "Unassigned";

  return (
    <Link
      href={`/tasks/${task.id}`}
      className="kanban-card"
      aria-label={`Open ${task.reference}: ${task.title}`}
    >
      <span className="kanban-card-inner">
        <span className="kanban-card-face kanban-card-front">
          <span className="kanban-card-topline">
            <small>{task.reference}</small>
            <i className="ri-arrow-right-up-line" aria-hidden="true" />
          </span>
          <strong>{task.title}</strong>
          <span className="kanban-owner">
            <i className="ri-user-3-line" aria-hidden="true" /> {owner}
          </span>
          <footer>
            <span className={`priority-${task.priority}`}>
              {task.priority}
            </span>
            <time>
              <i className="ri-calendar-line" aria-hidden="true" />{" "}
              {format(new Date(task.current_deadline), "dd MMM")}
            </time>
          </footer>
          <span className="kanban-flip-hint">
            <i className="ri-refresh-line" aria-hidden="true" /> Hover for
            details
          </span>
        </span>
        <span className="kanban-card-face kanban-card-back">
          <span className="kanban-card-back-heading">
            <span>{formatWorkStatus(task.status)}</span>
            <i className="ri-external-link-line" aria-hidden="true" />
          </span>
          <strong>{task.title}</strong>
          <span className="kanban-card-description">
            {task.description || "No additional instructions provided."}
          </span>
          <span className="kanban-progress-label">
            <span>Progress</span>
            <strong>{task.progress_percentage}%</strong>
          </span>
          <span className="kanban-progress-track" aria-hidden="true">
            <span style={{ width: `${task.progress_percentage}%` }} />
          </span>
          <span className="kanban-card-open">View complete task</span>
        </span>
      </span>
    </Link>
  );
}

export default async function Board() {
  const { client: s, userId, isAdmin } = await getTaskAccess();
  let query = s
    .from("tasks")
    .select(
      "id,reference,title,description,status,priority,progress_percentage,current_deadline,owner:profiles!tasks_primary_owner_id_fkey(full_name)",
    )
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(300);
  if (!isAdmin) query = query.or(ownTaskFilter(userId));
  const { data: tasks } = await query;
  return (
    <main className="page">
      <div className="page-heading">
        <div>
          <h1 className="h3 fw-bold">Task board</h1>
          <p className="text-secondary">
            Lifecycle workload grouped by current status.
          </p>
        </div>
        <Link href="/tasks/new" className="btn btn-primary align-self-start">
          <i className="ri-add-line me-1" /> Create task
        </Link>
      </div>
      <div className="kanban-board">
        {columns.map((column) => {
          const items = (tasks ?? []).filter((t) =>
            column.statuses.includes(t.status),
          );
          const visibleItems = items.slice(0, VISIBLE_TASK_LIMIT);
          const additionalItems = items.slice(VISIBLE_TASK_LIMIT);
          return (
            <section
              className={`kanban-column kanban-column-${column.key}`}
              key={column.key}
            >
              <header>
                <strong>{column.label}</strong>
                <span>{items.length}</span>
              </header>
              <div className="kanban-card-list">
                {visibleItems.map((task) => (
                  <TaskCard task={task} key={task.id} />
                ))}
                {additionalItems.length > 0 && (
                  <details className="kanban-more">
                    <summary>
                      <span className="kanban-show-more">
                        Show {additionalItems.length} more
                      </span>
                      <span className="kanban-show-less">Show less</span>
                      <i className="ri-arrow-down-s-line" aria-hidden="true" />
                    </summary>
                    <div className="kanban-more-cards">
                      {additionalItems.map((task) => (
                        <TaskCard task={task} key={task.id} />
                      ))}
                    </div>
                  </details>
                )}
                {!items.length && <div className="kanban-empty">No tasks</div>}
              </div>
            </section>
          );
        })}
      </div>
    </main>
  );
}
