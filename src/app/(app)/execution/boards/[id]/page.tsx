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

  // Las imágenes (bloques y pizarras) se ven con URLs firmadas del bucket
  // privado: se piden todas de una vez aquí para que la página llegue con ellas.
  const bloques = sanearBloques(board.blocks);
  const rutas = [
    ...new Set(
      bloques.flatMap((b) =>
        b.tipo === "imagen" ? [b.ruta] : b.tipo === "pizarra" ? b.elementos.flatMap((e) => (e.ruta ? [e.ruta] : [])) : []
      )
    )
  ];
  const urls: Record<string, string> = {};
  if (rutas.length) {
    const { data: firmadas } = await supabase.storage.from("board-images").createSignedUrls(rutas, 60 * 60 * 12);
    for (const f of firmadas ?? []) if (f.path && f.signedUrl) urls[f.path] = f.signedUrl;
  }

  return (
    <main className="ex-main xr bd-main">
      <BoardEditor
        id={board.id}
        titulo={board.title}
        bloques={bloques}
        urls={urls}
        version={board.version}
        proyecto={{ id: board.project_id, titulo: proyecto?.title ?? "Proyecto" }}
        tarea={tarea ? { id: tarea.id, titulo: tarea.title } : null}
        editable={puede !== false}
        iaDisponible={Boolean(iaDeepSeek().apiKey)}
      />
    </main>
  );
}
