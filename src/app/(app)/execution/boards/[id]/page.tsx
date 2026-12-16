import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/data/session";
import { iaDeepSeek } from "@/config/env";
import { sanearBloques } from "@/lib/domain/execution/board-bloques.ts";
import BoardEditor from "./BoardEditor";
import "../../execution.css";
import "./board.css";

// Un board (D-215): la página de trabajo de una tarea, a pantalla completa.
export default async function BoardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const supabase = await createClient();

  const { data: board } = await supabase
    .from("project_boards")
    .select("id, title, blocks, version, project_id, task_id, updated_at")
    .eq("id", id)
    .maybeSingle();
  if (!board) notFound();

  const [{ data: proyecto }, { data: tarea }, { data: puede }] = await Promise.all([
    supabase.from("projects").select("id, title").eq("id", board.project_id).maybeSingle(),
    board.task_id ? supabase.from("tasks").select("id, title, status").eq("id", board.task_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.rpc("can_edit_project", { p_project_id: board.project_id })
  ]);

  return (
    <main className="ex-main xr bd-main">
      <BoardEditor
        id={board.id}
        titulo={board.title}
        bloques={sanearBloques(board.blocks)}
        version={board.version}
        proyecto={{ id: board.project_id, titulo: proyecto?.title ?? "Proyecto" }}
        tarea={tarea ? { id: tarea.id, titulo: tarea.title } : null}
        editable={puede !== false}
        iaDisponible={Boolean(iaDeepSeek().apiKey)}
      />
    </main>
  );
}
