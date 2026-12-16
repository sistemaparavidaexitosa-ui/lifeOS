"use client";
// El HILO de una tarea: comentarios y cambios de estado en una sola corriente.
//
// Antes eran dos tarjetas apiladas —toda la conversación, y debajo toda la
// cronología— con dos relojes que además iban en sentidos opuestos. Para saber
// si un comentario se escribió antes o después de que la tarea se bloqueara
// había que cruzar dos listas a ojo. Son el mismo hilo: un cambio de estado es
// lo que en un chat serían los mensajitos grises de sistema, y es justo lo que
// explica por qué el comentario siguiente dice lo que dice.
//
// El orden y el formato viven en domain/execution/thread.ts, probados sin
// React. Aquí solo se pinta.

import { useMemo, useState, useTransition } from "react";
import { addTaskComment } from "./task-detail-actions";
import { createReminder, pinCommentToLogbook, reactDone, toggleReaction, type PinType } from "./thread-actions";
import {
  summarizeReactions,
  toggleIntent,
  DONE_EMOJI,
  REACTION_PALETTE,
  type ReactionLike
} from "@/lib/domain/execution/reactions.ts";
import { PRESET_LABEL, type ReminderPreset } from "@/lib/domain/execution/reminders.ts";
import { mergeThread, describeTransition } from "@/lib/domain/execution/thread.ts";
import type { RosterMember } from "@/lib/domain/execution/mentions.ts";
import { STATUS_META } from "./status-meta";
import type { TaskStatus } from "@/lib/domain/types.ts";
import MenuSurface from "@/components/MenuSurface";
import { CommentBody, MentionComposer } from "./mention-ui";
import { useThreadRealtime } from "@/lib/hooks/useThreadRealtime";

interface CommentLite {
  id: string;
  body: string;
  author_name: string;
  mentions: string[];
  created_at: string;
}

interface ReactionLite {
  comment_id: string;
  user_id: string;
  emoji: string;
}

interface HistoryLite {
  id: string;
  from_state: string | null;
  to_state: string;
  ts: string;
}

/** El nombre legible de un estado, o el crudo si algún día aparece uno nuevo. */
function stateLabel(state: string): string {
  return STATUS_META[state as TaskStatus]?.label ?? state;
}

const PRESETS: ReminderPreset[] = ["manana", "en-3-dias", "proxima-semana"];

export default function TaskThreadPanel({
  taskId,
  comments,
  history,
  reactions,
  viewerId,
  roster,
  onSaved
}: {
  taskId: string;
  comments: CommentLite[];
  history: HistoryLite[];
  reactions: ReactionLite[];
  viewerId: string;
  roster: RosterMember[];
  onSaved: () => void;
}) {
  const [body, setBody] = useState("");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const entries = useMemo(
    () =>
      mergeThread(
        comments.map((c) => ({ id: c.id, body: c.body, authorName: c.author_name, createdAt: c.created_at })),
        history.map((h) => ({ id: h.id, fromState: h.from_state, toState: h.to_state, ts: h.ts }))
      ),
    [comments, history]
  );

  // Lo que escriba un compañero aparece sin recargar. `onSaved` es el mismo
  // camino que ya se usa tras una acción propia: una sola manera de refrescar.
  useThreadRealtime(taskId, onSaved);

  const reactionRows: ReactionLike[] = useMemo(
    () => reactions.map((r) => ({ commentId: r.comment_id, userId: r.user_id, emoji: r.emoji })),
    [reactions]
  );

  /** El menú de acciones abierto, si hay alguno: un comentario a la vez. */
  const [openFor, setOpenFor] = useState<string | null>(null);
  const [actionAnchor, setActionAnchor] = useState<HTMLElement | null>(null);

  function react(commentId: string, emoji: string) {
    const intent = toggleIntent(reactionRows, commentId, viewerId, emoji);
    startTransition(async () => {
      // El ✅ es el único que además intenta cerrar la tarea; el resto solo
      // reacciona. Por eso son dos acciones y no una con un `if` dentro.
      const result = emoji === DONE_EMOJI ? await reactDone(commentId, taskId, intent) : await toggleReaction(commentId, emoji, intent);
      setError(result.ok ? null : (result.reason ?? "No se pudo reaccionar."));
      onSaved();
    });
  }

  function pin(commentId: string, type: PinType) {
    setOpenFor(null);
    setActionAnchor(null);
    startTransition(async () => {
      const result = await pinCommentToLogbook(commentId, type);
      setError(result.ok ? null : (result.reason ?? "No se pudo fijar."));
    });
  }

  function remind(commentId: string, preset: ReminderPreset) {
    setOpenFor(null);
    setActionAnchor(null);
    startTransition(async () => {
      const result = await createReminder("comment", commentId, preset, "");
      setError(result.ok ? null : (result.reason ?? "No se pudo crear el recordatorio."));
    });
  }

  function send() {
    startTransition(async () => {
      try {
        await addTaskComment(taskId, body);
        setBody("");
        setError(null);
        onSaved();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Error");
      }
    });
  }

  return (
    <div className="xr-hilo">
      <h3 className="xr-etiqueta">Comentarios</h3>
      {!entries.length && (
        <div className="xr-ayuda">
          Sin actividad todavía. Usa @ para mencionar a alguien del espacio.
        </div>
      )}

      <div style={{ marginTop: 6 }}>
        {entries.map((e) =>
          e.kind === "system" ? (
            <div key={e.id} className="xr-hilo-sistema">
              {describeTransition(e.fromState && stateLabel(e.fromState), stateLabel(e.toState))} ·{" "}
              {new Date(e.at).toLocaleString()}
            </div>
          ) : (
            <div key={e.id} className="xr-comentario">
              <div className="xr-comentario-texto">
                <CommentBody body={e.body} roster={roster} />
              </div>

              <div className="xr-comentario-acciones">
                {summarizeReactions(reactionRows, e.id, viewerId).map((rx) => (
                  <button
                    key={rx.emoji}
                    className="xr-reaccion"
                    aria-pressed={rx.mine}
                    disabled={pending}
                    onClick={() => react(e.id, rx.emoji)}
                    aria-label={`${rx.emoji} · ${rx.count}${rx.mine ? " · reaccionaste" : ""}`}
                  >
                    {rx.emoji} {rx.count}
                  </button>
                ))}
                <button
                  className="xr-reaccion"
                  disabled={pending}
                  onClick={(ev) => {
                    setOpenFor(openFor === e.id ? null : e.id);
                    setActionAnchor(openFor === e.id ? null : ev.currentTarget);
                  }}
                  aria-label="Reaccionar, fijar o recordar"
                >
                  ⋯
                </button>
              </div>

              <div className="xr-comentario-firma">
                {e.authorName} · {new Date(e.at).toLocaleString()}
              </div>
            </div>
          )
        )}
      </div>

      <MentionComposer
        roster={roster}
        value={body}
        onChange={setBody}
        onSend={send}
        pending={pending}
        placeholder="Escribe un comentario, usa @ para mencionar…"
      />

      {openFor && actionAnchor && (
        <MenuSurface
          anchor={actionAnchor}
          align="start"
          width={228}
          label="Acciones sobre el comentario"
          onClose={() => {
            setOpenFor(null);
            setActionAnchor(null);
          }}
        >
          <div className="flex gap-1 flex-wrap" style={{ padding: "6px 8px" }}>
            {REACTION_PALETTE.map((emoji) => (
              <button
                key={emoji}
                className="btn-ghost btn-sm"
                style={{ padding: "2px 8px", minHeight: 28 }}
                disabled={pending}
                onClick={() => {
                  const id = openFor;
                  setOpenFor(null);
                  setActionAnchor(null);
                  react(id, emoji);
                }}
                aria-label={emoji === DONE_EMOJI ? "Marcar como hecho (completa la tarea)" : `Reaccionar con ${emoji}`}
              >
                {emoji}
              </button>
            ))}
          </div>
          <button className="ex-menu-item" disabled={pending} onClick={() => pin(openFor, "decision")}>
            Fijar como decisión
          </button>
          <button className="ex-menu-item" disabled={pending} onClick={() => pin(openFor, "learning")}>
            Fijar como aprendizaje
          </button>
          {PRESETS.map((preset) => (
            <button key={preset} className="ex-menu-item" disabled={pending} onClick={() => remind(openFor, preset)}>
              Recordarme: {PRESET_LABEL[preset].toLowerCase()}
            </button>
          ))}
        </MenuSurface>
      )}

      {error && (
        <div className="text-xs" style={{ color: "var(--danger)", marginTop: 6 }}>
          {error}
        </div>
      )}
    </div>
  );
}
