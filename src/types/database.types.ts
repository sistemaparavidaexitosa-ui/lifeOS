export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      accounts: {
        Row: {
          created_at: string
          currency: string
          id: string
          name: string
          opening_balance: number
          type: string
          user_id: string
        }
        Insert: {
          created_at?: string
          currency?: string
          id?: string
          name: string
          opening_balance?: number
          type: string
          user_id: string
        }
        Update: {
          created_at?: string
          currency?: string
          id?: string
          name?: string
          opening_balance?: number
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      agente_acciones: {
        Row: {
          antes: Json | null
          cascada: Json
          created_at: string
          despues: Json | null
          estado: string
          fila_id: string | null
          id: string
          mensaje_id: string | null
          motivo: string | null
          operacion: string
          origen: string
          propuesta: Json | null
          resuelta_at: string | null
          resumen: string
          tabla: string
          tipo: string
          user_id: string
        }
        Insert: {
          antes?: Json | null
          cascada?: Json
          created_at?: string
          despues?: Json | null
          estado: string
          fila_id?: string | null
          id?: string
          mensaje_id?: string | null
          motivo?: string | null
          operacion: string
          origen?: string
          propuesta?: Json | null
          resuelta_at?: string | null
          resumen?: string
          tabla: string
          tipo: string
          user_id: string
        }
        Update: {
          antes?: Json | null
          cascada?: Json
          created_at?: string
          despues?: Json | null
          estado?: string
          fila_id?: string | null
          id?: string
          mensaje_id?: string | null
          motivo?: string | null
          operacion?: string
          origen?: string
          propuesta?: Json | null
          resuelta_at?: string | null
          resumen?: string
          tabla?: string
          tipo?: string
          user_id?: string
        }
        Relationships: []
      }
      agente_confianza: {
        Row: {
          aprobaciones_seguidas: number
          directo: boolean
          tipo: string
          updated_at: string
          user_id: string
        }
        Insert: {
          aprobaciones_seguidas?: number
          directo?: boolean
          tipo: string
          updated_at?: string
          user_id: string
        }
        Update: {
          aprobaciones_seguidas?: number
          directo?: boolean
          tipo?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ai_chat_messages: {
        Row: {
          content: string
          created_at: string
          fact_ids: string[]
          id: string
          kind: string
          leido_at: string | null
          role: string
          secciones: Json
          user_id: string
        }
        Insert: {
          content: string
          created_at?: string
          fact_ids?: string[]
          id?: string
          kind?: string
          leido_at?: string | null
          role: string
          secciones?: Json
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          fact_ids?: string[]
          id?: string
          kind?: string
          leido_at?: string | null
          role?: string
          secciones?: Json
          user_id?: string
        }
        Relationships: []
      }
      ai_job_runs: {
        Row: {
          created_at: string
          facts_hash: string
          job: string
          local_date: string
          outcome: string
          user_id: string
        }
        Insert: {
          created_at?: string
          facts_hash?: string
          job: string
          local_date: string
          outcome?: string
          user_id: string
        }
        Update: {
          created_at?: string
          facts_hash?: string
          job?: string
          local_date?: string
          outcome?: string
          user_id?: string
        }
        Relationships: []
      }
      assets: {
        Row: {
          as_of: string
          created_at: string
          currency: string
          id: string
          kind: string
          name: string
          source: string
          user_id: string
          value: number
        }
        Insert: {
          as_of?: string
          created_at?: string
          currency?: string
          id?: string
          kind?: string
          name: string
          source?: string
          user_id: string
          value?: number
        }
        Update: {
          as_of?: string
          created_at?: string
          currency?: string
          id?: string
          kind?: string
          name?: string
          source?: string
          user_id?: string
          value?: number
        }
        Relationships: []
      }
      audit_log: {
        Row: {
          action: string
          correlation_id: string
          created_at: string
          id: string
          meta: Json | null
          object: string | null
          user_id: string
        }
        Insert: {
          action: string
          correlation_id?: string
          created_at?: string
          id?: string
          meta?: Json | null
          object?: string | null
          user_id: string
        }
        Update: {
          action?: string
          correlation_id?: string
          created_at?: string
          id?: string
          meta?: Json | null
          object?: string | null
          user_id?: string
        }
        Relationships: []
      }
      automation_runs: {
        Row: {
          automation_id: string
          detail: string
          id: string
          outcome: string
          result: string
          subject_id: string | null
          ts: string
        }
        Insert: {
          automation_id: string
          detail?: string
          id?: string
          outcome?: string
          result: string
          subject_id?: string | null
          ts?: string
        }
        Update: {
          automation_id?: string
          detail?: string
          id?: string
          outcome?: string
          result?: string
          subject_id?: string | null
          ts?: string
        }
        Relationships: [
          {
            foreignKeyName: "automation_runs_automation_id_fkey"
            columns: ["automation_id"]
            isOneToOne: false
            referencedRelation: "automations"
            referencedColumns: ["id"]
          },
        ]
      }
      automations: {
        Row: {
          action_params: Json
          action_type: string
          authorized: boolean
          created_at: string
          enabled: boolean
          id: string
          name: string
          trigger_params: Json
          trigger_type: string
          user_id: string
        }
        Insert: {
          action_params?: Json
          action_type?: string
          authorized?: boolean
          created_at?: string
          enabled?: boolean
          id?: string
          name: string
          trigger_params?: Json
          trigger_type?: string
          user_id: string
        }
        Update: {
          action_params?: Json
          action_type?: string
          authorized?: boolean
          created_at?: string
          enabled?: boolean
          id?: string
          name?: string
          trigger_params?: Json
          trigger_type?: string
          user_id?: string
        }
        Relationships: []
      }
      body_measurements: {
        Row: {
          body_fat_pct: number | null
          created_at: string
          id: string
          local_date: string
          user_id: string
          weight_kg: number
        }
        Insert: {
          body_fat_pct?: number | null
          created_at?: string
          id?: string
          local_date: string
          user_id: string
          weight_kg: number
        }
        Update: {
          body_fat_pct?: number | null
          created_at?: string
          id?: string
          local_date?: string
          user_id?: string
          weight_kg?: number
        }
        Relationships: []
      }
      book_notes: {
        Row: {
          book_id: string
          created_at: string
          id: string
          page_ref: number
          text: string
        }
        Insert: {
          book_id: string
          created_at?: string
          id?: string
          page_ref?: number
          text: string
        }
        Update: {
          book_id?: string
          created_at?: string
          id?: string
          page_ref?: number
          text?: string
        }
        Relationships: [
          {
            foreignKeyName: "book_notes_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "books"
            referencedColumns: ["id"]
          },
        ]
      }
      book_progress: {
        Row: {
          book_id: string
          created_at: string
          id: string
          local_date: string
          page: number
        }
        Insert: {
          book_id: string
          created_at?: string
          id?: string
          local_date: string
          page: number
        }
        Update: {
          book_id?: string
          created_at?: string
          id?: string
          local_date?: string
          page?: number
        }
        Relationships: [
          {
            foreignKeyName: "book_progress_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "books"
            referencedColumns: ["id"]
          },
        ]
      }
      books: {
        Row: {
          author: string
          category: string
          cover_url: string
          current_page: number
          finished_at: string | null
          id: string
          started_at: string | null
          status: string
          title: string
          total_pages: number
          updated_at: string
          user_id: string
        }
        Insert: {
          author?: string
          category?: string
          cover_url?: string
          current_page?: number
          finished_at?: string | null
          id?: string
          started_at?: string | null
          status?: string
          title: string
          total_pages?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          author?: string
          category?: string
          cover_url?: string
          current_page?: number
          finished_at?: string | null
          id?: string
          started_at?: string | null
          status?: string
          title?: string
          total_pages?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      budget_carryovers: {
        Row: {
          amount: number
          budget_id: string
          created_at: string
          id: string
          period_key: string
          user_id: string
        }
        Insert: {
          amount: number
          budget_id: string
          created_at?: string
          id?: string
          period_key: string
          user_id: string
        }
        Update: {
          amount?: number
          budget_id?: string
          created_at?: string
          id?: string
          period_key?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "budget_carryovers_budget_id_fkey"
            columns: ["budget_id"]
            isOneToOne: false
            referencedRelation: "budgets"
            referencedColumns: ["id"]
          },
        ]
      }
      budgets: {
        Row: {
          amount: number
          category: string
          created_at: string
          cycle: string
          id: string
          monthly_cost: number
          period: string
          q1_amount: number
          q2_amount: number
          user_id: string
        }
        Insert: {
          amount?: number
          category: string
          created_at?: string
          cycle?: string
          id?: string
          monthly_cost?: number
          period?: string
          q1_amount?: number
          q2_amount?: number
          user_id: string
        }
        Update: {
          amount?: number
          category?: string
          created_at?: string
          cycle?: string
          id?: string
          monthly_cost?: number
          period?: string
          q1_amount?: number
          q2_amount?: number
          user_id?: string
        }
        Relationships: []
      }
      cashback_cards: {
        Row: {
          account_id: string | null
          accrued_estimate: number
          created_at: string
          debt_id: string | null
          eligible_categories: string[]
          id: string
          name: string
          rate_pct: number
          user_id: string
        }
        Insert: {
          account_id?: string | null
          accrued_estimate?: number
          created_at?: string
          debt_id?: string | null
          eligible_categories?: string[]
          id?: string
          name: string
          rate_pct?: number
          user_id: string
        }
        Update: {
          account_id?: string | null
          accrued_estimate?: number
          created_at?: string
          debt_id?: string | null
          eligible_categories?: string[]
          id?: string
          name?: string
          rate_pct?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cashback_cards_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cashback_cards_debt_id_fkey"
            columns: ["debt_id"]
            isOneToOne: false
            referencedRelation: "debts"
            referencedColumns: ["id"]
          },
        ]
      }
      cashback_redemptions: {
        Row: {
          amount: number
          card_id: string
          id: string
          redeemed_at: string
        }
        Insert: {
          amount: number
          card_id: string
          id?: string
          redeemed_at?: string
        }
        Update: {
          amount?: number
          card_id?: string
          id?: string
          redeemed_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cashback_redemptions_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "cashback_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          id: string
          name: string
          user_id: string
        }
        Insert: {
          id?: string
          name: string
          user_id: string
        }
        Update: {
          id?: string
          name?: string
          user_id?: string
        }
        Relationships: []
      }
      centro_runs: {
        Row: {
          created_at: string
          facts_hash: string
          franja: string
          local_date: string
          outcome: string
          resumen: string
          user_id: string
        }
        Insert: {
          created_at?: string
          facts_hash?: string
          franja: string
          local_date: string
          outcome?: string
          resumen?: string
          user_id: string
        }
        Update: {
          created_at?: string
          facts_hash?: string
          franja?: string
          local_date?: string
          outcome?: string
          resumen?: string
          user_id?: string
        }
        Relationships: []
      }
      centro_tarjetas: {
        Row: {
          consulta: string
          created_at: string
          id: string
          parametros: Json
          posicion: number
          seccion: string
          titulo: string
          user_id: string
        }
        Insert: {
          consulta: string
          created_at?: string
          id?: string
          parametros?: Json
          posicion?: number
          seccion: string
          titulo: string
          user_id: string
        }
        Update: {
          consulta?: string
          created_at?: string
          id?: string
          parametros?: Json
          posicion?: number
          seccion?: string
          titulo?: string
          user_id?: string
        }
        Relationships: []
      }
      coach_proposals: {
        Row: {
          created_at: string
          detalle: string
          fact_ids: string[]
          fingerprint: string | null
          id: string
          message_id: string | null
          origen: string
          payload: Json
          resolved_at: string | null
          status: string
          tipo: string
          titulo: string
          user_id: string
        }
        Insert: {
          created_at?: string
          detalle?: string
          fact_ids?: string[]
          fingerprint?: string | null
          id?: string
          message_id?: string | null
          origen?: string
          payload?: Json
          resolved_at?: string | null
          status?: string
          tipo: string
          titulo: string
          user_id: string
        }
        Update: {
          created_at?: string
          detalle?: string
          fact_ids?: string[]
          fingerprint?: string | null
          id?: string
          message_id?: string | null
          origen?: string
          payload?: Json
          resolved_at?: string | null
          status?: string
          tipo?: string
          titulo?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "coach_proposals_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "ai_chat_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      comment_reactions: {
        Row: {
          comment_id: string
          created_at: string
          emoji: string
          user_id: string
        }
        Insert: {
          comment_id: string
          created_at?: string
          emoji: string
          user_id: string
        }
        Update: {
          comment_id?: string
          created_at?: string
          emoji?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "comment_reactions_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "comments"
            referencedColumns: ["id"]
          },
        ]
      }
      comment_reads: {
        Row: {
          comment_id: string
          read_at: string
          user_id: string
        }
        Insert: {
          comment_id: string
          read_at?: string
          user_id: string
        }
        Update: {
          comment_id?: string
          read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "comment_reads_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "comments"
            referencedColumns: ["id"]
          },
        ]
      }
      comments: {
        Row: {
          author_id: string
          author_name: string
          body: string
          created_at: string
          id: string
          mentioned_user_ids: string[]
          mentions: string[]
          read: boolean
          search: unknown
          subject_id: string
          subject_type: string
        }
        Insert: {
          author_id: string
          author_name: string
          body: string
          created_at?: string
          id?: string
          mentioned_user_ids?: string[]
          mentions?: string[]
          read?: boolean
          search?: unknown
          subject_id: string
          subject_type: string
        }
        Update: {
          author_id?: string
          author_name?: string
          body?: string
          created_at?: string
          id?: string
          mentioned_user_ids?: string[]
          mentions?: string[]
          read?: boolean
          search?: unknown
          subject_id?: string
          subject_type?: string
        }
        Relationships: []
      }
      consents: {
        Row: {
          id: string
          purpose: string
          status: string
          ts: string
          user_id: string
          version: string
        }
        Insert: {
          id?: string
          purpose: string
          status: string
          ts?: string
          user_id: string
          version?: string
        }
        Update: {
          id?: string
          purpose?: string
          status?: string
          ts?: string
          user_id?: string
          version?: string
        }
        Relationships: []
      }
      daily_plans: {
        Row: {
          approved: boolean
          approved_at: string | null
          created_at: string
          id: string
          local_date: string
          one_thing: string
          one_thing_project_id: string | null
          one_thing_task_id: string | null
          task_ids: string[]
          user_id: string
        }
        Insert: {
          approved?: boolean
          approved_at?: string | null
          created_at?: string
          id?: string
          local_date: string
          one_thing?: string
          one_thing_project_id?: string | null
          one_thing_task_id?: string | null
          task_ids?: string[]
          user_id: string
        }
        Update: {
          approved?: boolean
          approved_at?: string | null
          created_at?: string
          id?: string
          local_date?: string
          one_thing?: string
          one_thing_project_id?: string | null
          one_thing_task_id?: string | null
          task_ids?: string[]
          user_id?: string
        }
        Relationships: []
      }
      daily_reflections: {
        Row: {
          created_at: string
          energy: number | null
          id: string
          local_date: string
          mood: number | null
          reflection: string
          reflection_prompt: string
          sleep_hours: number | null
          updated_at: string
          user_id: string
          wins: string
        }
        Insert: {
          created_at?: string
          energy?: number | null
          id?: string
          local_date: string
          mood?: number | null
          reflection?: string
          reflection_prompt?: string
          sleep_hours?: number | null
          updated_at?: string
          user_id: string
          wins?: string
        }
        Update: {
          created_at?: string
          energy?: number | null
          id?: string
          local_date?: string
          mood?: number | null
          reflection?: string
          reflection_prompt?: string
          sleep_hours?: number | null
          updated_at?: string
          user_id?: string
          wins?: string
        }
        Relationships: []
      }
      debt_adjustments: {
        Row: {
          amount: number
          created_at: string
          debt_id: string
          id: string
          kind: string
          note: string
          occurred_on: string
          user_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          debt_id: string
          id?: string
          kind: string
          note?: string
          occurred_on: string
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          debt_id?: string
          id?: string
          kind?: string
          note?: string
          occurred_on?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "debt_adjustments_debt_id_fkey"
            columns: ["debt_id"]
            isOneToOne: false
            referencedRelation: "debts"
            referencedColumns: ["id"]
          },
        ]
      }
      debts: {
        Row: {
          balance: number
          created_at: string
          due_day: number
          id: string
          min_payment: number
          name: string
          original_amount: number | null
          rate: number
          started_on: string | null
          user_id: string
        }
        Insert: {
          balance?: number
          created_at?: string
          due_day?: number
          id?: string
          min_payment?: number
          name: string
          original_amount?: number | null
          rate?: number
          started_on?: string | null
          user_id: string
        }
        Update: {
          balance?: number
          created_at?: string
          due_day?: number
          id?: string
          min_payment?: number
          name?: string
          original_amount?: number | null
          rate?: number
          started_on?: string | null
          user_id?: string
        }
        Relationships: []
      }
      family_members: {
        Row: {
          created_at: string
          id: string
          member_type: string
          name: string
          relationship: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          member_type?: string
          name: string
          relationship: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          member_type?: string
          name?: string
          relationship?: string
          user_id?: string
        }
        Relationships: []
      }
      financial_goals: {
        Row: {
          account_ids: string[]
          created_at: string
          current_amount: number
          family_member_id: string | null
          horizon: string | null
          id: string
          name: string
          priority: string
          target: number
          user_id: string
        }
        Insert: {
          account_ids?: string[]
          created_at?: string
          current_amount?: number
          family_member_id?: string | null
          horizon?: string | null
          id?: string
          name: string
          priority?: string
          target?: number
          user_id: string
        }
        Update: {
          account_ids?: string[]
          created_at?: string
          current_amount?: number
          family_member_id?: string | null
          horizon?: string | null
          id?: string
          name?: string
          priority?: string
          target?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "financial_goals_family_member_id_fkey"
            columns: ["family_member_id"]
            isOneToOne: false
            referencedRelation: "family_members"
            referencedColumns: ["id"]
          },
        ]
      }
      folders: {
        Row: {
          color: string
          created_at: string
          id: string
          name: string
          position: number
          workspace_id: string
        }
        Insert: {
          color?: string
          created_at?: string
          id?: string
          name: string
          position?: number
          workspace_id: string
        }
        Update: {
          color?: string
          created_at?: string
          id?: string
          name?: string
          position?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "folders_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      food_entries: {
        Row: {
          brand: string
          carbs_g: number
          created_at: string
          fat_g: number
          food_id: string | null
          grams: number
          id: string
          kcal: number
          local_date: string
          meal: string
          name: string
          position: number
          protein_g: number
          user_id: string
        }
        Insert: {
          brand?: string
          carbs_g?: number
          created_at?: string
          fat_g?: number
          food_id?: string | null
          grams: number
          id?: string
          kcal: number
          local_date: string
          meal: string
          name: string
          position?: number
          protein_g?: number
          user_id: string
        }
        Update: {
          brand?: string
          carbs_g?: number
          created_at?: string
          fat_g?: number
          food_id?: string | null
          grams?: number
          id?: string
          kcal?: number
          local_date?: string
          meal?: string
          name?: string
          position?: number
          protein_g?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "food_entries_food_id_fkey"
            columns: ["food_id"]
            isOneToOne: false
            referencedRelation: "foods"
            referencedColumns: ["id"]
          },
        ]
      }
      foods: {
        Row: {
          brand: string
          carbs_100g: number
          created_at: string
          fat_100g: number
          fetched_at: string
          id: string
          kcal_100g: number
          name: string
          protein_100g: number
          search: unknown
          serving_g: number | null
          serving_label: string
          source: string
          source_ref: string
        }
        Insert: {
          brand?: string
          carbs_100g?: number
          created_at?: string
          fat_100g?: number
          fetched_at?: string
          id?: string
          kcal_100g: number
          name: string
          protein_100g?: number
          search?: unknown
          serving_g?: number | null
          serving_label?: string
          source: string
          source_ref: string
        }
        Update: {
          brand?: string
          carbs_100g?: number
          created_at?: string
          fat_100g?: number
          fetched_at?: string
          id?: string
          kcal_100g?: number
          name?: string
          protein_100g?: number
          search?: unknown
          serving_g?: number | null
          serving_label?: string
          source?: string
          source_ref?: string
        }
        Relationships: []
      }
      graph_edge_rules: {
        Row: {
          anchor_column: string | null
          column_kind: string
          direction: string
          implementado_por: string
          lookup_key: string | null
          lookup_scope_column: string | null
          lookup_table: string | null
          lookup_value: string | null
          nombre: string
          notes: string
          rel_type: string
          row_filter: string | null
          source_column: string
          source_table: string
          target_table: string
        }
        Insert: {
          anchor_column?: string | null
          column_kind: string
          direction?: string
          implementado_por: string
          lookup_key?: string | null
          lookup_scope_column?: string | null
          lookup_table?: string | null
          lookup_value?: string | null
          nombre: string
          notes?: string
          rel_type: string
          row_filter?: string | null
          source_column: string
          source_table: string
          target_table?: string
        }
        Update: {
          anchor_column?: string | null
          column_kind?: string
          direction?: string
          implementado_por?: string
          lookup_key?: string | null
          lookup_scope_column?: string | null
          lookup_table?: string | null
          lookup_value?: string | null
          nombre?: string
          notes?: string
          rel_type?: string
          row_filter?: string | null
          source_column?: string
          source_table?: string
          target_table?: string
        }
        Relationships: [
          {
            foreignKeyName: "graph_edge_rules_rel_type_fkey"
            columns: ["rel_type"]
            isOneToOne: false
            referencedRelation: "graph_rel_types"
            referencedColumns: ["rel_type"]
          },
        ]
      }
      graph_edges: {
        Row: {
          confidence: number | null
          created_at: string
          created_by: string | null
          metadata: Json | null
          origin: string
          project_id: string | null
          rel_type: string
          source_id: string
          target_id: string
          user_id: string | null
          weight: number | null
          workspace_id: string | null
        }
        Insert: {
          confidence?: number | null
          created_at?: string
          created_by?: string | null
          metadata?: Json | null
          origin?: string
          project_id?: string | null
          rel_type: string
          source_id: string
          target_id: string
          user_id?: string | null
          weight?: number | null
          workspace_id?: string | null
        }
        Update: {
          confidence?: number | null
          created_at?: string
          created_by?: string | null
          metadata?: Json | null
          origin?: string
          project_id?: string | null
          rel_type?: string
          source_id?: string
          target_id?: string
          user_id?: string | null
          weight?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "graph_edges_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "graph_edges_rel_type_fkey"
            columns: ["rel_type"]
            isOneToOne: false
            referencedRelation: "graph_rel_types"
            referencedColumns: ["rel_type"]
          },
          {
            foreignKeyName: "graph_edges_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "graph_nodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "graph_edges_target_id_fkey"
            columns: ["target_id"]
            isOneToOne: false
            referencedRelation: "graph_nodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "graph_edges_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      graph_layouts: {
        Row: {
          node_id: string
          updated_at: string
          user_id: string
          view: string
          x: number
          y: number
        }
        Insert: {
          node_id: string
          updated_at?: string
          user_id: string
          view?: string
          x: number
          y: number
        }
        Update: {
          node_id?: string
          updated_at?: string
          user_id?: string
          view?: string
          x?: number
          y?: number
        }
        Relationships: [
          {
            foreignKeyName: "graph_layouts_node_id_fkey"
            columns: ["node_id"]
            isOneToOne: false
            referencedRelation: "graph_nodes"
            referencedColumns: ["id"]
          },
        ]
      }
      graph_node_types: {
        Row: {
          color: string
          is_projected: boolean
          label: string
          label_plural: string
          node_type: string
          position: number
        }
        Insert: {
          color?: string
          is_projected?: boolean
          label: string
          label_plural?: string
          node_type: string
          position?: number
        }
        Update: {
          color?: string
          is_projected?: boolean
          label?: string
          label_plural?: string
          node_type?: string
          position?: number
        }
        Relationships: []
      }
      graph_nodes: {
        Row: {
          archived_at: string | null
          created_at: string
          entity_id: string | null
          entity_table: string | null
          id: string
          label: string
          metadata: Json | null
          node_type: string
          project_id: string | null
          scope: string
          updated_at: string
          user_id: string | null
          workspace_id: string | null
        }
        Insert: {
          archived_at?: string | null
          created_at?: string
          entity_id?: string | null
          entity_table?: string | null
          id?: string
          label?: string
          metadata?: Json | null
          node_type: string
          project_id?: string | null
          scope: string
          updated_at?: string
          user_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          entity_id?: string | null
          entity_table?: string | null
          id?: string
          label?: string
          metadata?: Json | null
          node_type?: string
          project_id?: string | null
          scope?: string
          updated_at?: string
          user_id?: string | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "graph_nodes_node_type_fkey"
            columns: ["node_type"]
            isOneToOne: false
            referencedRelation: "graph_node_types"
            referencedColumns: ["node_type"]
          },
          {
            foreignKeyName: "graph_nodes_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "graph_nodes_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      graph_rel_types: {
        Row: {
          is_dependency: boolean
          is_symmetric: boolean
          label: string
          position: number
          rel_type: string
          reversed: boolean
        }
        Insert: {
          is_dependency?: boolean
          is_symmetric?: boolean
          label: string
          position?: number
          rel_type: string
          reversed?: boolean
        }
        Update: {
          is_dependency?: boolean
          is_symmetric?: boolean
          label?: string
          position?: number
          rel_type?: string
          reversed?: boolean
        }
        Relationships: []
      }
      graph_sources: {
        Row: {
          delete_trigger: boolean
          enabled: boolean
          entity_table: string
          label_column: string
          metadata_fields: string[]
          node_type: string
          notes: string
          parent_column: string | null
          parent_table: string | null
          project_column: string | null
          projector: string
          route_template: string
          row_filter: string | null
          scope: string
          tenant_column: string | null
          watch_columns: string[]
        }
        Insert: {
          delete_trigger?: boolean
          enabled?: boolean
          entity_table: string
          label_column: string
          metadata_fields?: string[]
          node_type: string
          notes?: string
          parent_column?: string | null
          parent_table?: string | null
          project_column?: string | null
          projector: string
          route_template?: string
          row_filter?: string | null
          scope: string
          tenant_column?: string | null
          watch_columns: string[]
        }
        Update: {
          delete_trigger?: boolean
          enabled?: boolean
          entity_table?: string
          label_column?: string
          metadata_fields?: string[]
          node_type?: string
          notes?: string
          parent_column?: string | null
          parent_table?: string | null
          project_column?: string | null
          projector?: string
          route_template?: string
          row_filter?: string | null
          scope?: string
          tenant_column?: string | null
          watch_columns?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "graph_sources_node_type_fkey"
            columns: ["node_type"]
            isOneToOne: false
            referencedRelation: "graph_node_types"
            referencedColumns: ["node_type"]
          },
        ]
      }
      habit_identity_traits: {
        Row: {
          created_at: string
          habit_id: string
          trait_id: string
        }
        Insert: {
          created_at?: string
          habit_id: string
          trait_id: string
        }
        Update: {
          created_at?: string
          habit_id?: string
          trait_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "habit_identity_traits_habit_id_fkey"
            columns: ["habit_id"]
            isOneToOne: false
            referencedRelation: "habits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "habit_identity_traits_trait_id_fkey"
            columns: ["trait_id"]
            isOneToOne: false
            referencedRelation: "identity_traits"
            referencedColumns: ["id"]
          },
        ]
      }
      habit_logs: {
        Row: {
          completed_at: string
          completion_pct: number
          energy: number | null
          habit_id: string
          id: string
          log_date: string
          mood: number | null
          note: string
          status: string
          updated_at: string
        }
        Insert: {
          completed_at?: string
          completion_pct?: number
          energy?: number | null
          habit_id: string
          id?: string
          log_date: string
          mood?: number | null
          note?: string
          status?: string
          updated_at?: string
        }
        Update: {
          completed_at?: string
          completion_pct?: number
          energy?: number | null
          habit_id?: string
          id?: string
          log_date?: string
          mood?: number | null
          note?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "habit_logs_habit_id_fkey"
            columns: ["habit_id"]
            isOneToOne: false
            referencedRelation: "habits"
            referencedColumns: ["id"]
          },
        ]
      }
      habits: {
        Row: {
          category: string
          created_at: string
          cue: string
          duration_min: number
          id: string
          meal: string | null
          name: string
          position: number
          routine_id: string
          stack_after_habit_id: string | null
          two_min_version: string
          user_id: string
        }
        Insert: {
          category?: string
          created_at?: string
          cue?: string
          duration_min?: number
          id?: string
          meal?: string | null
          name: string
          position?: number
          routine_id: string
          stack_after_habit_id?: string | null
          two_min_version?: string
          user_id: string
        }
        Update: {
          category?: string
          created_at?: string
          cue?: string
          duration_min?: number
          id?: string
          meal?: string | null
          name?: string
          position?: number
          routine_id?: string
          stack_after_habit_id?: string | null
          two_min_version?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "habits_routine_id_fkey"
            columns: ["routine_id"]
            isOneToOne: false
            referencedRelation: "routines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "habits_stack_after_habit_id_fkey"
            columns: ["stack_after_habit_id"]
            isOneToOne: false
            referencedRelation: "habits"
            referencedColumns: ["id"]
          },
        ]
      }
      identity_brief_style: {
        Row: {
          action_done: boolean | null
          affirmation_count: number
          brief_id: string
          category_mix: string[]
          completion_pct: number | null
          created_at: string
          energy: number | null
          formula_version: number
          length_bucket: string
          local_date: string
          measured_at: string | null
          mood: number | null
          outcome_score: number | null
          reaction_score: number | null
          scene_kind: string
          tone: string
          user_id: string
          uses_numbers: boolean
        }
        Insert: {
          action_done?: boolean | null
          affirmation_count: number
          brief_id: string
          category_mix?: string[]
          completion_pct?: number | null
          created_at?: string
          energy?: number | null
          formula_version?: number
          length_bucket: string
          local_date: string
          measured_at?: string | null
          mood?: number | null
          outcome_score?: number | null
          reaction_score?: number | null
          scene_kind: string
          tone: string
          user_id: string
          uses_numbers?: boolean
        }
        Update: {
          action_done?: boolean | null
          affirmation_count?: number
          brief_id?: string
          category_mix?: string[]
          completion_pct?: number | null
          created_at?: string
          energy?: number | null
          formula_version?: number
          length_bucket?: string
          local_date?: string
          measured_at?: string | null
          mood?: number | null
          outcome_score?: number | null
          reaction_score?: number | null
          scene_kind?: string
          tone?: string
          user_id?: string
          uses_numbers?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "identity_brief_style_brief_id_fkey"
            columns: ["brief_id"]
            isOneToOne: true
            referencedRelation: "identity_briefs"
            referencedColumns: ["id"]
          },
        ]
      }
      identity_briefs: {
        Row: {
          action_done: boolean
          affirmations: Json
          agent_version: string
          created_at: string
          daily_action: Json | null
          fact_ids: string[]
          focus_area: string | null
          generation: number
          generator: string
          id: string
          identity_reminder: string
          local_date: string
          mantra: string | null
          model: string
          prompt_version: number
          quote: Json | null
          reactions: Json
          reflection_question: string
          updated_at: string
          user_id: string
          visualization: Json
        }
        Insert: {
          action_done?: boolean
          affirmations: Json
          agent_version?: string
          created_at?: string
          daily_action?: Json | null
          fact_ids?: string[]
          focus_area?: string | null
          generation?: number
          generator?: string
          id?: string
          identity_reminder: string
          local_date: string
          mantra?: string | null
          model?: string
          prompt_version: number
          quote?: Json | null
          reactions?: Json
          reflection_question: string
          updated_at?: string
          user_id: string
          visualization: Json
        }
        Update: {
          action_done?: boolean
          affirmations?: Json
          agent_version?: string
          created_at?: string
          daily_action?: Json | null
          fact_ids?: string[]
          focus_area?: string | null
          generation?: number
          generator?: string
          id?: string
          identity_reminder?: string
          local_date?: string
          mantra?: string | null
          model?: string
          prompt_version?: number
          quote?: Json | null
          reactions?: Json
          reflection_question?: string
          updated_at?: string
          user_id?: string
          visualization?: Json
        }
        Relationships: []
      }
      identity_profiles: {
        Row: {
          core_values: string[]
          created_at: string
          desired_identity: string
          inspirations: string[]
          motivational_tone: string
          updated_at: string
          user_id: string
          vision_statement: string
        }
        Insert: {
          core_values?: string[]
          created_at?: string
          desired_identity?: string
          inspirations?: string[]
          motivational_tone?: string
          updated_at?: string
          user_id: string
          vision_statement?: string
        }
        Update: {
          core_values?: string[]
          created_at?: string
          desired_identity?: string
          inspirations?: string[]
          motivational_tone?: string
          updated_at?: string
          user_id?: string
          vision_statement?: string
        }
        Relationships: []
      }
      identity_revisions: {
        Row: {
          changed_at: string
          core_values: string[]
          desired_identity: string
          id: string
          user_id: string
          vision_statement: string
        }
        Insert: {
          changed_at?: string
          core_values: string[]
          desired_identity: string
          id?: string
          user_id: string
          vision_statement: string
        }
        Update: {
          changed_at?: string
          core_values?: string[]
          desired_identity?: string
          id?: string
          user_id?: string
          vision_statement?: string
        }
        Relationships: []
      }
      identity_scores: {
        Row: {
          components: Json
          created_at: string
          formula_version: number
          local_date: string
          score: number
          user_id: string
        }
        Insert: {
          components?: Json
          created_at?: string
          formula_version: number
          local_date: string
          score: number
          user_id: string
        }
        Update: {
          components?: Json
          created_at?: string
          formula_version?: number
          local_date?: string
          score?: number
          user_id?: string
        }
        Relationships: []
      }
      identity_traits: {
        Row: {
          active: boolean
          area: string
          created_at: string
          id: string
          name: string
          position: number
          statement: string
          user_id: string
        }
        Insert: {
          active?: boolean
          area?: string
          created_at?: string
          id?: string
          name: string
          position?: number
          statement?: string
          user_id: string
        }
        Update: {
          active?: boolean
          area?: string
          created_at?: string
          id?: string
          name?: string
          position?: number
          statement?: string
          user_id?: string
        }
        Relationships: []
      }
      investment_movements: {
        Row: {
          amount: number
          created_at: string
          id: string
          investment_id: string
          kind: string
          note: string
          occurred_on: string
          user_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          id?: string
          investment_id: string
          kind: string
          note?: string
          occurred_on: string
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          investment_id?: string
          kind?: string
          note?: string
          occurred_on?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "investment_movements_investment_id_fkey"
            columns: ["investment_id"]
            isOneToOne: false
            referencedRelation: "investments"
            referencedColumns: ["id"]
          },
        ]
      }
      investments: {
        Row: {
          as_of: string
          broker: string
          created_at: string
          currency: string
          family_member_id: string | null
          id: string
          institution: string
          kind: string
          name: string
          principal: number
          rate: number
          source: string
          user_id: string
          valuation: number
        }
        Insert: {
          as_of?: string
          broker?: string
          created_at?: string
          currency?: string
          family_member_id?: string | null
          id?: string
          institution?: string
          kind: string
          name: string
          principal?: number
          rate?: number
          source?: string
          user_id: string
          valuation?: number
        }
        Update: {
          as_of?: string
          broker?: string
          created_at?: string
          currency?: string
          family_member_id?: string | null
          id?: string
          institution?: string
          kind?: string
          name?: string
          principal?: number
          rate?: number
          source?: string
          user_id?: string
          valuation?: number
        }
        Relationships: [
          {
            foreignKeyName: "investments_family_member_id_fkey"
            columns: ["family_member_id"]
            isOneToOne: false
            referencedRelation: "family_members"
            referencedColumns: ["id"]
          },
        ]
      }
      invitations: {
        Row: {
          created_at: string
          email: string
          expires_at: string
          id: string
          role: string
          status: string
          token: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          role?: string
          status?: string
          token?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          role?: string
          status?: string
          token?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invitations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      journal_entries: {
        Row: {
          category: string | null
          counterparty: string
          created_at: string
          debt_id: string | null
          dedupe_key: string
          effective_at: string
          entry_date: string
          family_member_id: string | null
          id: string
          memo: string
          reconciled: boolean
          source: string
          status: string
          type: string
          user_id: string
          version: number
        }
        Insert: {
          category?: string | null
          counterparty?: string
          created_at?: string
          debt_id?: string | null
          dedupe_key: string
          effective_at: string
          entry_date: string
          family_member_id?: string | null
          id?: string
          memo: string
          reconciled?: boolean
          source?: string
          status?: string
          type: string
          user_id: string
          version?: number
        }
        Update: {
          category?: string | null
          counterparty?: string
          created_at?: string
          debt_id?: string | null
          dedupe_key?: string
          effective_at?: string
          entry_date?: string
          family_member_id?: string | null
          id?: string
          memo?: string
          reconciled?: boolean
          source?: string
          status?: string
          type?: string
          user_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "fk_journal_entries_debt"
            columns: ["debt_id"]
            isOneToOne: false
            referencedRelation: "debts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_journal_entries_family_member"
            columns: ["family_member_id"]
            isOneToOne: false
            referencedRelation: "family_members"
            referencedColumns: ["id"]
          },
        ]
      }
      journal_lines: {
        Row: {
          account_id: string
          amount: number
          entry_id: string
          id: string
        }
        Insert: {
          account_id: string
          amount: number
          entry_id: string
          id?: string
        }
        Update: {
          account_id?: string
          amount?: number
          entry_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "journal_lines_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_lines_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      key_results: {
        Row: {
          baseline: number | null
          created_at: string
          goal_id: string
          id: string
          manual_current: number
          position: number
          source_id: string | null
          source_kind: string
          source_metric: string
          target: number
          title: string
          unit: string
        }
        Insert: {
          baseline?: number | null
          created_at?: string
          goal_id: string
          id?: string
          manual_current?: number
          position?: number
          source_id?: string | null
          source_kind?: string
          source_metric?: string
          target?: number
          title: string
          unit?: string
        }
        Update: {
          baseline?: number | null
          created_at?: string
          goal_id?: string
          id?: string
          manual_current?: number
          position?: number
          source_id?: string | null
          source_kind?: string
          source_metric?: string
          target?: number
          title?: string
          unit?: string
        }
        Relationships: [
          {
            foreignKeyName: "key_results_goal_id_fkey"
            columns: ["goal_id"]
            isOneToOne: false
            referencedRelation: "personal_goals"
            referencedColumns: ["id"]
          },
        ]
      }
      knowledge_items: {
        Row: {
          created_at: string
          id: string
          note: string
          project_id: string | null
          title: string
          type: string
          url: string
          user_id: string
          version: number
        }
        Insert: {
          created_at?: string
          id?: string
          note?: string
          project_id?: string | null
          title: string
          type: string
          url?: string
          user_id: string
          version?: number
        }
        Update: {
          created_at?: string
          id?: string
          note?: string
          project_id?: string | null
          title?: string
          type?: string
          url?: string
          user_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_items_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      liabilities: {
        Row: {
          as_of: string
          created_at: string
          currency: string
          id: string
          name: string
          source: string
          user_id: string
          value: number
        }
        Insert: {
          as_of?: string
          created_at?: string
          currency?: string
          id?: string
          name: string
          source?: string
          user_id: string
          value?: number
        }
        Update: {
          as_of?: string
          created_at?: string
          currency?: string
          id?: string
          name?: string
          source?: string
          user_id?: string
          value?: number
        }
        Relationships: []
      }
      logbook: {
        Row: {
          created_at: string
          id: string
          project_id: string | null
          text: string
          type: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          project_id?: string | null
          text: string
          type: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          project_id?: string | null
          text?: string
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "logbook_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      memberships: {
        Row: {
          created_at: string
          id: string
          role: string
          status: string
          user_id: string
          user_name: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: string
          status?: string
          user_id: string
          user_name: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: string
          status?: string
          user_id?: string
          user_name?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "memberships_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      memory_items: {
        Row: {
          created_at: string
          id: string
          origin: string
          scope: string
          text: string
          user_id: string
          valid_until: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          origin?: string
          scope: string
          text: string
          user_id: string
          valid_until?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          origin?: string
          scope?: string
          text?: string
          user_id?: string
          valid_until?: string | null
        }
        Relationships: []
      }
      nav_visitas: {
        Row: {
          created_at: string
          franja: string
          id: string
          local_date: string
          ruta: string
          user_id: string
        }
        Insert: {
          created_at?: string
          franja: string
          id?: string
          local_date: string
          ruta: string
          user_id: string
        }
        Update: {
          created_at?: string
          franja?: string
          id?: string
          local_date?: string
          ruta?: string
          user_id?: string
        }
        Relationships: []
      }
      net_worth_snapshots: {
        Row: {
          as_of: string
          assets: number
          created_at: string
          id: string
          liabilities: number
          method_version: string
          net: number
          user_id: string
        }
        Insert: {
          as_of?: string
          assets: number
          created_at?: string
          id?: string
          liabilities: number
          method_version?: string
          net: number
          user_id: string
        }
        Update: {
          as_of?: string
          assets?: number
          created_at?: string
          id?: string
          liabilities?: number
          method_version?: string
          net?: number
          user_id?: string
        }
        Relationships: []
      }
      notebooks: {
        Row: {
          color: string
          created_at: string
          created_by: string | null
          created_by_name: string
          icon: string
          id: string
          position: number
          title: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          color?: string
          created_at?: string
          created_by?: string | null
          created_by_name?: string
          icon?: string
          id?: string
          position?: number
          title: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          color?: string
          created_at?: string
          created_by?: string | null
          created_by_name?: string
          icon?: string
          id?: string
          position?: number
          title?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notebooks_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      notes: {
        Row: {
          body: string
          created_at: string
          created_by: string | null
          created_by_name: string
          id: string
          notebook_id: string
          position: number
          search: unknown
          title: string
          updated_at: string
          updated_by: string | null
          updated_by_name: string
          version: number
        }
        Insert: {
          body?: string
          created_at?: string
          created_by?: string | null
          created_by_name?: string
          id?: string
          notebook_id: string
          position?: number
          search?: unknown
          title?: string
          updated_at?: string
          updated_by?: string | null
          updated_by_name?: string
          version?: number
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string | null
          created_by_name?: string
          id?: string
          notebook_id?: string
          position?: number
          search?: unknown
          title?: string
          updated_at?: string
          updated_by?: string | null
          updated_by_name?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "notes_notebook_id_fkey"
            columns: ["notebook_id"]
            isOneToOne: false
            referencedRelation: "notebooks"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_prefs: {
        Row: {
          assignments: boolean
          coach_enabled: boolean
          coach_morning_hour: number
          coach_night_hour: number
          coach_push: boolean
          created_at: string
          digest_hour: number
          due_digest: boolean
          mentions: boolean
          reminders: boolean
          user_id: string
        }
        Insert: {
          assignments?: boolean
          coach_enabled?: boolean
          coach_morning_hour?: number
          coach_night_hour?: number
          coach_push?: boolean
          created_at?: string
          digest_hour?: number
          due_digest?: boolean
          mentions?: boolean
          reminders?: boolean
          user_id: string
        }
        Update: {
          assignments?: boolean
          coach_enabled?: boolean
          coach_morning_hour?: number
          coach_night_hour?: number
          coach_push?: boolean
          created_at?: string
          digest_hour?: number
          due_digest?: boolean
          mentions?: boolean
          reminders?: boolean
          user_id?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string
          created_at: string
          dedupe_key: string
          delivered_at: string | null
          delivery_attempts: number
          href: string
          id: string
          kind: string
          read_at: string | null
          title: string
          user_id: string
        }
        Insert: {
          body?: string
          created_at?: string
          dedupe_key: string
          delivered_at?: string | null
          delivery_attempts?: number
          href: string
          id?: string
          kind: string
          read_at?: string | null
          title: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          dedupe_key?: string
          delivered_at?: string | null
          delivery_attempts?: number
          href?: string
          id?: string
          kind?: string
          read_at?: string | null
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      nutrition_profiles: {
        Row: {
          activity_level: string
          birth_date: string
          created_at: string
          fat_pct: number
          goal: string
          height_cm: number
          kcal_override: number | null
          protein_g_per_kg: number
          sex: string
          updated_at: string
          user_id: string
          weight_kg: number
        }
        Insert: {
          activity_level?: string
          birth_date: string
          created_at?: string
          fat_pct?: number
          goal?: string
          height_cm: number
          kcal_override?: number | null
          protein_g_per_kg?: number
          sex: string
          updated_at?: string
          user_id: string
          weight_kg: number
        }
        Update: {
          activity_level?: string
          birth_date?: string
          created_at?: string
          fat_pct?: number
          goal?: string
          height_cm?: number
          kcal_override?: number | null
          protein_g_per_kg?: number
          sex?: string
          updated_at?: string
          user_id?: string
          weight_kg?: number
        }
        Relationships: []
      }
      occupations: {
        Row: {
          category: string
          created_at: string
          days: number[]
          end_time: string
          id: string
          occ_date: string | null
          recurring: boolean
          source: string
          start_time: string
          title: string
          user_id: string
        }
        Insert: {
          category?: string
          created_at?: string
          days?: number[]
          end_time: string
          id?: string
          occ_date?: string | null
          recurring?: boolean
          source?: string
          start_time: string
          title: string
          user_id: string
        }
        Update: {
          category?: string
          created_at?: string
          days?: number[]
          end_time?: string
          id?: string
          occ_date?: string | null
          recurring?: boolean
          source?: string
          start_time?: string
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      personal_goals: {
        Row: {
          achieved_at: string | null
          area: string
          created_at: string
          description: string
          horizon: string | null
          id: string
          status: string
          title: string
          user_id: string
        }
        Insert: {
          achieved_at?: string | null
          area?: string
          created_at?: string
          description?: string
          horizon?: string | null
          id?: string
          status?: string
          title: string
          user_id: string
        }
        Update: {
          achieved_at?: string | null
          area?: string
          created_at?: string
          description?: string
          horizon?: string | null
          id?: string
          status?: string
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          activity_window_end: string
          activity_window_start: string
          ai_domains: string[]
          created_at: string
          currency: string
          cycle: string
          is_admin: boolean
          locale: string
          name: string
          onboarded: boolean
          quincenal_income: number
          theme: string
          timezone: string
          updated_at: string
          user_id: string
        }
        Insert: {
          activity_window_end?: string
          activity_window_start?: string
          ai_domains?: string[]
          created_at?: string
          currency?: string
          cycle?: string
          is_admin?: boolean
          locale?: string
          name?: string
          onboarded?: boolean
          quincenal_income?: number
          theme?: string
          timezone?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          activity_window_end?: string
          activity_window_start?: string
          ai_domains?: string[]
          created_at?: string
          currency?: string
          cycle?: string
          is_admin?: boolean
          locale?: string
          name?: string
          onboarded?: boolean
          quincenal_income?: number
          theme?: string
          timezone?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      project_boards: {
        Row: {
          blocks: Json
          created_at: string
          created_by: string
          id: string
          project_id: string
          task_id: string | null
          title: string
          updated_at: string
          version: number
        }
        Insert: {
          blocks?: Json
          created_at?: string
          created_by?: string
          id?: string
          project_id: string
          task_id?: string | null
          title: string
          updated_at?: string
          version?: number
        }
        Update: {
          blocks?: Json
          created_at?: string
          created_by?: string
          id?: string
          project_id?: string
          task_id?: string | null
          title?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "project_boards_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_boards_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      project_shares: {
        Row: {
          access_level: string
          created_at: string
          id: string
          project_id: string
          workspace_id: string
        }
        Insert: {
          access_level?: string
          created_at?: string
          id?: string
          project_id: string
          workspace_id: string
        }
        Update: {
          access_level?: string
          created_at?: string
          id?: string
          project_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_shares_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: true
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_shares_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          area: string
          created_at: string
          dependencies: string
          depends_on: string[]
          description: string
          folder_id: string | null
          id: string
          notes: string
          objective: string
          owner_id: string
          owner_name: string
          priority: string
          resources: string
          results: string
          risks: string
          search: unknown
          status: string
          tags: string[]
          target_date: string | null
          title: string
          version: number
          workspace_id: string
        }
        Insert: {
          area?: string
          created_at?: string
          dependencies?: string
          depends_on?: string[]
          description?: string
          folder_id?: string | null
          id?: string
          notes?: string
          objective?: string
          owner_id: string
          owner_name?: string
          priority?: string
          resources?: string
          results?: string
          risks?: string
          search?: unknown
          status?: string
          tags?: string[]
          target_date?: string | null
          title: string
          version?: number
          workspace_id: string
        }
        Update: {
          area?: string
          created_at?: string
          dependencies?: string
          depends_on?: string[]
          description?: string
          folder_id?: string | null
          id?: string
          notes?: string
          objective?: string
          owner_id?: string
          owner_name?: string
          priority?: string
          resources?: string
          results?: string
          risks?: string
          search?: unknown
          status?: string
          tags?: string[]
          target_date?: string | null
          title?: string
          version?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "projects_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          failure_count: number
          id: string
          last_seen_at: string
          p256dh: string
          user_agent: string | null
          user_id: string
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          failure_count?: number
          id?: string
          last_seen_at?: string
          p256dh: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          failure_count?: number
          id?: string
          last_seen_at?: string
          p256dh?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      reading_plan_weeks: {
        Row: {
          book_id: string
          created_at: string
          id: string
          position: number
          week_start: string
        }
        Insert: {
          book_id: string
          created_at?: string
          id?: string
          position?: number
          week_start: string
        }
        Update: {
          book_id?: string
          created_at?: string
          id?: string
          position?: number
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "reading_plan_weeks_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "books"
            referencedColumns: ["id"]
          },
        ]
      }
      recommendations: {
        Row: {
          actions: Json
          assumptions: Json
          confidence: string
          created_at: string
          domain: string
          evidence: Json
          fingerprint: string | null
          id: string
          impact: string
          requires_confirmation: boolean
          status: string
          text: string
          type: string
          user_id: string
        }
        Insert: {
          actions?: Json
          assumptions?: Json
          confidence: string
          created_at?: string
          domain: string
          evidence?: Json
          fingerprint?: string | null
          id?: string
          impact?: string
          requires_confirmation?: boolean
          status?: string
          text: string
          type: string
          user_id: string
        }
        Update: {
          actions?: Json
          assumptions?: Json
          confidence?: string
          created_at?: string
          domain?: string
          evidence?: Json
          fingerprint?: string | null
          id?: string
          impact?: string
          requires_confirmation?: boolean
          status?: string
          text?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      reminders: {
        Row: {
          created_at: string
          done: boolean
          id: string
          notified_at: string | null
          remind_at: string | null
          remind_on: string
          subject_id: string
          subject_type: string
          text: string
          user_id: string
        }
        Insert: {
          created_at?: string
          done?: boolean
          id?: string
          notified_at?: string | null
          remind_at?: string | null
          remind_on: string
          subject_id: string
          subject_type: string
          text?: string
          user_id: string
        }
        Update: {
          created_at?: string
          done?: boolean
          id?: string
          notified_at?: string | null
          remind_at?: string | null
          remind_on?: string
          subject_id?: string
          subject_type?: string
          text?: string
          user_id?: string
        }
        Relationships: []
      }
      ritual_policy: {
        Row: {
          ai_enabled: boolean
          blocking: boolean
          enabled: boolean
          frequency: string
          id: boolean
          max_routine_steps: number
          steps: string[]
          updated_at: string
          updated_by: string | null
          window_end: number
          window_start: number
        }
        Insert: {
          ai_enabled?: boolean
          blocking?: boolean
          enabled?: boolean
          frequency?: string
          id?: boolean
          max_routine_steps?: number
          steps?: string[]
          updated_at?: string
          updated_by?: string | null
          window_end?: number
          window_start?: number
        }
        Update: {
          ai_enabled?: boolean
          blocking?: boolean
          enabled?: boolean
          frequency?: string
          id?: boolean
          max_routine_steps?: number
          steps?: string[]
          updated_at?: string
          updated_by?: string | null
          window_end?: number
          window_start?: number
        }
        Relationships: []
      }
      ritual_prefs: {
        Row: {
          ai_enabled: boolean
          created_at: string
          enabled: boolean
          nav_mode: string
          steps_off: string[]
          updated_at: string
          user_id: string
        }
        Insert: {
          ai_enabled?: boolean
          created_at?: string
          enabled?: boolean
          nav_mode?: string
          steps_off?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          ai_enabled?: boolean
          created_at?: string
          enabled?: boolean
          nav_mode?: string
          steps_off?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ritual_runs: {
        Row: {
          brief_attempted: boolean
          completed_at: string | null
          last_step: string
          local_date: string
          skipped: boolean
          started_at: string
          steps_done: number
          steps_total: number
          user_id: string
        }
        Insert: {
          brief_attempted?: boolean
          completed_at?: string | null
          last_step?: string
          local_date: string
          skipped?: boolean
          started_at?: string
          steps_done?: number
          steps_total?: number
          user_id: string
        }
        Update: {
          brief_attempted?: boolean
          completed_at?: string | null
          last_step?: string
          local_date?: string
          skipped?: boolean
          started_at?: string
          steps_done?: number
          steps_total?: number
          user_id?: string
        }
        Relationships: []
      }
      routine_runs: {
        Row: {
          completed_at: string | null
          id: string
          local_date: string
          routine_id: string
          started_at: string
        }
        Insert: {
          completed_at?: string | null
          id?: string
          local_date: string
          routine_id: string
          started_at?: string
        }
        Update: {
          completed_at?: string | null
          id?: string
          local_date?: string
          routine_id?: string
          started_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "routine_runs_routine_id_fkey"
            columns: ["routine_id"]
            isOneToOne: false
            referencedRelation: "routines"
            referencedColumns: ["id"]
          },
        ]
      }
      routines: {
        Row: {
          active: boolean
          created_at: string
          frequency: string
          id: string
          identity: string
          name: string
          occupation_id: string | null
          position: number
          user_id: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          frequency?: string
          id?: string
          identity?: string
          name: string
          occupation_id?: string | null
          position?: number
          user_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          frequency?: string
          id?: string
          identity?: string
          name?: string
          occupation_id?: string | null
          position?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "routines_occupation_id_fkey"
            columns: ["occupation_id"]
            isOneToOne: false
            referencedRelation: "occupations"
            referencedColumns: ["id"]
          },
        ]
      }
      savings_goals: {
        Row: {
          created_at: string
          current_amount: number
          id: string
          monthly: number
          name: string
          priority: string
          target: number
          target_date: string | null
          type: string
          user_id: string
        }
        Insert: {
          created_at?: string
          current_amount?: number
          id?: string
          monthly?: number
          name: string
          priority?: string
          target?: number
          target_date?: string | null
          type?: string
          user_id: string
        }
        Update: {
          created_at?: string
          current_amount?: number
          id?: string
          monthly?: number
          name?: string
          priority?: string
          target?: number
          target_date?: string | null
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      sugerencias_app: {
        Row: {
          created_at: string
          detalle: string
          estado: string
          evidencia: Json
          id: string
          titulo: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          detalle?: string
          estado?: string
          evidencia?: Json
          id?: string
          titulo: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          detalle?: string
          estado?: string
          evidencia?: Json
          id?: string
          titulo?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      task_assignees: {
        Row: {
          task_id: string
          user_id: string | null
          user_name: string
        }
        Insert: {
          task_id: string
          user_id?: string | null
          user_name: string
        }
        Update: {
          task_id?: string
          user_id?: string | null
          user_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_assignees_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_files: {
        Row: {
          content_type: string
          created_at: string
          file_name: string
          id: string
          size_bytes: number
          storage_path: string
          task_id: string
          uploaded_by: string
        }
        Insert: {
          content_type?: string
          created_at?: string
          file_name: string
          id?: string
          size_bytes?: number
          storage_path: string
          task_id: string
          uploaded_by: string
        }
        Update: {
          content_type?: string
          created_at?: string
          file_name?: string
          id?: string
          size_bytes?: number
          storage_path?: string
          task_id?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_files_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_groups: {
        Row: {
          color: string
          created_at: string
          id: string
          name: string
          position: number
          project_id: string
        }
        Insert: {
          color?: string
          created_at?: string
          id?: string
          name?: string
          position?: number
          project_id: string
        }
        Update: {
          color?: string
          created_at?: string
          id?: string
          name?: string
          position?: number
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_groups_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      task_history: {
        Row: {
          from_state: string | null
          id: string
          task_id: string
          to_state: string
          ts: string
        }
        Insert: {
          from_state?: string | null
          id?: string
          task_id: string
          to_state: string
          ts?: string
        }
        Update: {
          from_state?: string | null
          id?: string
          task_id?: string
          to_state?: string
          ts?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_history_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          completed_at: string | null
          created_at: string
          deps: string[]
          description: string
          due: string | null
          est: number
          group_id: string | null
          id: string
          impact: boolean
          parent_task_id: string | null
          position: number
          priority: string
          project_id: string
          search: unknown
          start_date: string | null
          status: string
          title: string
          urgent: boolean
          version: number
        }
        Insert: {
          completed_at?: string | null
          created_at?: string
          deps?: string[]
          description?: string
          due?: string | null
          est?: number
          group_id?: string | null
          id?: string
          impact?: boolean
          parent_task_id?: string | null
          position?: number
          priority?: string
          project_id: string
          search?: unknown
          start_date?: string | null
          status?: string
          title: string
          urgent?: boolean
          version?: number
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          deps?: string[]
          description?: string
          due?: string | null
          est?: number
          group_id?: string | null
          id?: string
          impact?: boolean
          parent_task_id?: string | null
          position?: number
          priority?: string
          project_id?: string
          search?: unknown
          start_date?: string | null
          status?: string
          title?: string
          urgent?: boolean
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "tasks_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "task_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_parent_task_id_fkey"
            columns: ["parent_task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      template_catalog: {
        Row: {
          created_at: string
          id: string
          kind: string
          payload: Json
          position: number
          slug: string
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          kind: string
          payload: Json
          position?: number
          slug: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          payload?: Json
          position?: number
          slug?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      watchlist: {
        Row: {
          created_at: string
          id: string
          nombre: string
          ticker: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          nombre?: string
          ticker: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          nombre?: string
          ticker?: string
          user_id?: string
        }
        Relationships: []
      }
      weekly_reviews: {
        Row: {
          blocked_count: number
          completed_count: number
          created_at: string
          id: string
          progress_pct: number
          review_date: string
          user_id: string
        }
        Insert: {
          blocked_count?: number
          completed_count?: number
          created_at?: string
          id?: string
          progress_pct?: number
          review_date?: string
          user_id: string
        }
        Update: {
          blocked_count?: number
          completed_count?: number
          created_at?: string
          id?: string
          progress_pct?: number
          review_date?: string
          user_id?: string
        }
        Relationships: []
      }
      workspace_activity: {
        Row: {
          actor: string
          actor_id: string | null
          created_at: string
          id: string
          project_id: string | null
          search: unknown
          text: string
          type: string
          workspace_id: string
        }
        Insert: {
          actor: string
          actor_id?: string | null
          created_at?: string
          id?: string
          project_id?: string | null
          search?: unknown
          text: string
          type: string
          workspace_id: string
        }
        Update: {
          actor?: string
          actor_id?: string | null
          created_at?: string
          id?: string
          project_id?: string | null
          search?: unknown
          text?: string
          type?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_activity_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_activity_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspaces: {
        Row: {
          color: string
          created_at: string
          id: string
          is_personal: boolean
          name: string
          owner_id: string
        }
        Insert: {
          color?: string
          created_at?: string
          id?: string
          is_personal?: boolean
          name: string
          owner_id: string
        }
        Update: {
          color?: string
          created_at?: string
          id?: string
          is_personal?: boolean
          name?: string
          owner_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_invitation: {
        Args: { p_token: string }
        Returns: {
          message: string
          ok: boolean
          workspace_id: string
        }[]
      }
      buscar_en_todo: {
        Args: { p_limite?: number; p_tablas: string[]; p_texto: string }
        Returns: {
          etiqueta: string
          id: string
          similitud: number
          tabla: string
        }[]
      }
      can_edit_comment_subject: {
        Args: { p_subject_id: string; p_subject_type: string }
        Returns: boolean
      }
      can_edit_notebook: { Args: { p_notebook_id: string }; Returns: boolean }
      can_edit_project: { Args: { p_project_id: string }; Returns: boolean }
      can_view_comment_subject: {
        Args: { p_subject_id: string; p_subject_type: string }
        Returns: boolean
      }
      crear_posicion: {
        Args: {
          p_broker: string
          p_currency: string
          p_family_member_id?: string
          p_fecha: string
          p_institution: string
          p_kind: string
          p_monto: number
          p_name: string
          p_rate: number
          p_source: string
        }
        Returns: string
      }
      enqueue_notification: {
        Args: {
          p_body: string
          p_dedupe_key: string
          p_href: string
          p_kind: string
          p_title: string
          p_user_id: string
        }
        Returns: string
      }
      graph_acceso_espacios: { Args: never; Returns: string[] }
      graph_acceso_espacios_de: { Args: { p_uid: string }; Returns: string[] }
      graph_acceso_proyectos: { Args: never; Returns: string[] }
      graph_acceso_proyectos_de: { Args: { p_uid: string }; Returns: string[] }
      graph_aceptar_arista: { Args: { p_proposal: string }; Returns: string }
      graph_all: {
        Args: { p_limit?: number; p_node_types?: string[]; p_scope?: string }
        Returns: {
          depth: number
          entity_id: string
          entity_table: string
          label: string
          metadata: Json
          node_id: string
          node_type: string
          scope: string
          truncated: boolean
        }[]
      }
      graph_backfill_edges: {
        Args: { p_source_table: string }
        Returns: number
      }
      graph_backfill_source: {
        Args: { p_entity_table: string }
        Returns: number
      }
      graph_cadenas: {
        Args: { p_entity_ids: string[]; p_max_depth?: number }
        Returns: {
          depth: number
          entity_id: string
          entity_table: string
          label: string
          node_id: string
          node_type: string
          parent_id: string
          root_entity_id: string
          root_label: string
          via_rel: string
        }[]
      }
      graph_cadenas_de: {
        Args: { p_entity_ids: string[]; p_max_depth?: number; p_uid: string }
        Returns: {
          depth: number
          entity_id: string
          entity_table: string
          label: string
          node_id: string
          node_type: string
          parent_id: string
          root_entity_id: string
          root_label: string
          via_rel: string
        }[]
      }
      graph_check_integrity: {
        Args: never
        Returns: {
          motivo: string
          rel_type: string
          source_id: string
          target_id: string
        }[]
      }
      graph_detectar_de: {
        Args: { p_uid: string }
        Returns: {
          patron: string
          rel_type: string
          similitud: number
          source_entity_id: string
          source_label: string
          source_table: string
          target_entity_id: string
          target_label: string
          target_table: string
        }[]
      }
      graph_edges_ddl: { Args: { p_source_table: string }; Returns: string }
      graph_edges_deriva: {
        Args: never
        Returns: {
          lado: string
          rel_type: string
          source_id: string
          target_id: string
        }[]
      }
      graph_edges_expected: {
        Args: never
        Returns: {
          rel_type: string
          source_id: string
          target_id: string
        }[]
      }
      graph_edges_of: {
        Args: { p_nodes: string[] }
        Returns: {
          confidence: number
          origin: string
          rel_type: string
          source_id: string
          target_id: string
          weight: number
        }[]
      }
      graph_edges_trigger_ddl: {
        Args: { p_source_table: string }
        Returns: string
      }
      graph_edges_validar: {
        Args: { p_source_table: string }
        Returns: undefined
      }
      graph_impact: {
        Args: {
          p_direction?: string
          p_max_depth?: number
          p_max_nodes?: number
          p_root: string
        }
        Returns: {
          depth: number
          entity_id: string
          entity_table: string
          label: string
          node_id: string
          node_type: string
          parent_id: string
          truncated: boolean
          via_rel: string
        }[]
      }
      graph_install_edges: {
        Args: { p_source_table: string }
        Returns: undefined
      }
      graph_install_source: {
        Args: { p_entity_table: string }
        Returns: undefined
      }
      graph_meta: { Args: { p_campos: string[]; p_row: Json }; Returns: Json }
      graph_misma_audiencia: {
        Args: {
          a: Database["public"]["Tables"]["graph_nodes"]["Row"]
          b: Database["public"]["Tables"]["graph_nodes"]["Row"]
        }
        Returns: boolean
      }
      graph_node_of: { Args: { p_entity_id: string }; Returns: string }
      graph_nodo_visible: {
        Args: {
          p_proj: string[]
          p_project_id: string
          p_scope: string
          p_uid: string
          p_user_id: string
          p_workspace_id: string
          p_ws: string[]
        }
        Returns: boolean
      }
      graph_registry_args: {
        Args: { p_entity_table: string }
        Returns: string[]
      }
      graph_registry_ddl: {
        Args: { p_entity_table: string }
        Returns: string[]
      }
      graph_registry_deriva: {
        Args: never
        Returns: {
          entity_table: string
          faltan: number
          sobran: number
        }[]
      }
      graph_registry_diff: {
        Args: never
        Returns: {
          entity_table: string
          motivo: string
          trigger_name: string
        }[]
      }
      graph_registry_funcion: { Args: { p_projector: string }; Returns: string }
      graph_registry_validar: {
        Args: { p_entity_table: string }
        Returns: undefined
      }
      graph_search: {
        Args: { p_limit?: number; p_query: string }
        Returns: {
          entity_id: string
          entity_table: string
          label: string
          node_id: string
          node_type: string
          similitud: number
        }[]
      }
      graph_subgraph: {
        Args: {
          p_max_depth?: number
          p_max_nodes?: number
          p_node_types?: string[]
          p_rel_types?: string[]
          p_root: string
        }
        Returns: {
          depth: number
          entity_id: string
          entity_table: string
          label: string
          metadata: Json
          node_id: string
          node_type: string
          scope: string
          truncated: boolean
        }[]
      }
      graph_system_edges: {
        Args: { p_rel: string; p_source: string; p_targets: string[] }
        Returns: undefined
      }
      graph_system_edges_in: {
        Args: { p_rel: string; p_sources: string[]; p_target: string }
        Returns: undefined
      }
      habit_log_series: {
        Args: { p_from: string; p_to: string }
        Returns: {
          dates: string[]
          energies: number[]
          habit_id: string
          moods: number[]
          pcts: number[]
          statuses: string[]
        }[]
      }
      habit_log_series_de: {
        Args: { p_from: string; p_to: string; p_uid: string }
        Returns: {
          dates: string[]
          energies: number[]
          habit_id: string
          moods: number[]
          pcts: number[]
          statuses: string[]
        }[]
      }
      has_notebook_access: { Args: { p_notebook_id: string }; Returns: boolean }
      has_project_access: { Args: { p_project_id: string }; Returns: boolean }
      invitation_preview: {
        Args: { p_token: string }
        Returns: {
          email_hint: string
          expires_at: string
          role: string
          state: string
          workspace_name: string
        }[]
      }
      is_admin: { Args: never; Returns: boolean }
      is_workspace_member: {
        Args: { p_workspace_id: string }
        Returns: boolean
      }
      list_workspace_members: {
        Args: { p_workspace_id: string }
        Returns: {
          created_at: string
          id: string
          role: string
          status: string
          user_id: string
          user_name: string
          workspace_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "memberships"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      recalcular_inversion: { Args: { p_id: string }; Returns: undefined }
      ritual_gate: {
        Args: { p_date: string }
        Returns: {
          ai_enabled: boolean
          blocking: boolean
          frequency: string
          max_routine_steps: number
          policy_enabled: boolean
          pref_ai: boolean
          pref_enabled: boolean
          pref_nav_mode: string
          pref_steps_off: string[]
          run_exists: boolean
          steps: string[]
          window_end: number
          window_start: number
        }[]
      }
      search_notes: {
        Args: { p_query: string; p_workspace_id: string }
        Returns: {
          id: string
          notebook_id: string
          notebook_title: string
          snippet: string
          title: string
          updated_at: string
          updated_by_name: string
        }[]
      }
      search_workspace: {
        Args: {
          p_author?: string
          p_before?: string
          p_kind?: string
          p_query: string
          p_since?: string
          p_workspace_id: string
        }
        Returns: {
          at: string
          id: string
          kind: string
          notebook_id: string
          project_id: string
          rank: number
          snippet: string
          task_id: string
          title: string
        }[]
      }
      sin_acentos: { Args: { p_texto: string }; Returns: string }
      workspace_role: { Args: { p_workspace_id: string }; Returns: string }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  storage: {
    Tables: {
      buckets: {
        Row: {
          allowed_mime_types: string[] | null
          avif_autodetection: boolean | null
          created_at: string | null
          file_size_limit: number | null
          id: string
          name: string
          owner: string | null
          owner_id: string | null
          public: boolean | null
          type: Database["storage"]["Enums"]["buckettype"]
          updated_at: string | null
          versioning_status: string
        }
        Insert: {
          allowed_mime_types?: string[] | null
          avif_autodetection?: boolean | null
          created_at?: string | null
          file_size_limit?: number | null
          id: string
          name: string
          owner?: string | null
          owner_id?: string | null
          public?: boolean | null
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string | null
          versioning_status?: string
        }
        Update: {
          allowed_mime_types?: string[] | null
          avif_autodetection?: boolean | null
          created_at?: string | null
          file_size_limit?: number | null
          id?: string
          name?: string
          owner?: string | null
          owner_id?: string | null
          public?: boolean | null
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string | null
          versioning_status?: string
        }
        Relationships: []
      }
      buckets_analytics: {
        Row: {
          created_at: string
          deleted_at: string | null
          format: string
          id: string
          name: string
          type: Database["storage"]["Enums"]["buckettype"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          format?: string
          id?: string
          name: string
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          format?: string
          id?: string
          name?: string
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string
        }
        Relationships: []
      }
      buckets_vectors: {
        Row: {
          created_at: string
          id: string
          type: Database["storage"]["Enums"]["buckettype"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          id: string
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string
        }
        Relationships: []
      }
      iceberg_namespaces: {
        Row: {
          bucket_name: string
          catalog_id: string
          created_at: string
          id: string
          metadata: Json
          name: string
          updated_at: string
        }
        Insert: {
          bucket_name: string
          catalog_id: string
          created_at?: string
          id?: string
          metadata?: Json
          name: string
          updated_at?: string
        }
        Update: {
          bucket_name?: string
          catalog_id?: string
          created_at?: string
          id?: string
          metadata?: Json
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "iceberg_namespaces_catalog_id_fkey"
            columns: ["catalog_id"]
            isOneToOne: false
            referencedRelation: "buckets_analytics"
            referencedColumns: ["id"]
          },
        ]
      }
      iceberg_tables: {
        Row: {
          bucket_name: string
          catalog_id: string
          created_at: string
          id: string
          location: string
          name: string
          namespace_id: string
          remote_table_id: string | null
          shard_id: string | null
          shard_key: string | null
          updated_at: string
        }
        Insert: {
          bucket_name: string
          catalog_id: string
          created_at?: string
          id?: string
          location: string
          name: string
          namespace_id: string
          remote_table_id?: string | null
          shard_id?: string | null
          shard_key?: string | null
          updated_at?: string
        }
        Update: {
          bucket_name?: string
          catalog_id?: string
          created_at?: string
          id?: string
          location?: string
          name?: string
          namespace_id?: string
          remote_table_id?: string | null
          shard_id?: string | null
          shard_key?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "iceberg_tables_catalog_id_fkey"
            columns: ["catalog_id"]
            isOneToOne: false
            referencedRelation: "buckets_analytics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "iceberg_tables_namespace_id_fkey"
            columns: ["namespace_id"]
            isOneToOne: false
            referencedRelation: "iceberg_namespaces"
            referencedColumns: ["id"]
          },
        ]
      }
      migrations: {
        Row: {
          executed_at: string | null
          hash: string
          id: number
          name: string
        }
        Insert: {
          executed_at?: string | null
          hash: string
          id: number
          name: string
        }
        Update: {
          executed_at?: string | null
          hash?: string
          id?: number
          name?: string
        }
        Relationships: []
      }
      objects: {
        Row: {
          archived_at: string | null
          bucket_id: string | null
          created_at: string | null
          id: string
          is_delete_marker: boolean
          is_versioned: boolean
          last_accessed_at: string | null
          metadata: Json | null
          name: string | null
          owner: string | null
          owner_id: string | null
          path_tokens: string[] | null
          updated_at: string | null
          user_metadata: Json | null
          version: string | null
        }
        Insert: {
          archived_at?: string | null
          bucket_id?: string | null
          created_at?: string | null
          id?: string
          is_delete_marker?: boolean
          is_versioned?: boolean
          last_accessed_at?: string | null
          metadata?: Json | null
          name?: string | null
          owner?: string | null
          owner_id?: string | null
          path_tokens?: string[] | null
          updated_at?: string | null
          user_metadata?: Json | null
          version?: string | null
        }
        Update: {
          archived_at?: string | null
          bucket_id?: string | null
          created_at?: string | null
          id?: string
          is_delete_marker?: boolean
          is_versioned?: boolean
          last_accessed_at?: string | null
          metadata?: Json | null
          name?: string | null
          owner?: string | null
          owner_id?: string | null
          path_tokens?: string[] | null
          updated_at?: string | null
          user_metadata?: Json | null
          version?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "objects_bucketId_fkey"
            columns: ["bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets"
            referencedColumns: ["id"]
          },
        ]
      }
      s3_multipart_uploads: {
        Row: {
          bucket_id: string
          created_at: string
          id: string
          in_progress_size: number
          key: string
          metadata: Json | null
          owner_id: string | null
          upload_signature: string
          user_metadata: Json | null
          version: string
        }
        Insert: {
          bucket_id: string
          created_at?: string
          id: string
          in_progress_size?: number
          key: string
          metadata?: Json | null
          owner_id?: string | null
          upload_signature: string
          user_metadata?: Json | null
          version: string
        }
        Update: {
          bucket_id?: string
          created_at?: string
          id?: string
          in_progress_size?: number
          key?: string
          metadata?: Json | null
          owner_id?: string | null
          upload_signature?: string
          user_metadata?: Json | null
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "s3_multipart_uploads_bucket_id_fkey"
            columns: ["bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets"
            referencedColumns: ["id"]
          },
        ]
      }
      s3_multipart_uploads_parts: {
        Row: {
          bucket_id: string
          created_at: string
          etag: string
          id: string
          key: string
          owner_id: string | null
          part_number: number
          size: number
          upload_id: string
          version: string
        }
        Insert: {
          bucket_id: string
          created_at?: string
          etag: string
          id?: string
          key: string
          owner_id?: string | null
          part_number: number
          size?: number
          upload_id: string
          version: string
        }
        Update: {
          bucket_id?: string
          created_at?: string
          etag?: string
          id?: string
          key?: string
          owner_id?: string | null
          part_number?: number
          size?: number
          upload_id?: string
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "s3_multipart_uploads_parts_bucket_id_fkey"
            columns: ["bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "s3_multipart_uploads_parts_upload_id_fkey"
            columns: ["upload_id"]
            isOneToOne: false
            referencedRelation: "s3_multipart_uploads"
            referencedColumns: ["id"]
          },
        ]
      }
      vector_indexes: {
        Row: {
          bucket_id: string
          created_at: string
          data_type: string
          dimension: number
          distance_metric: string
          id: string
          metadata_configuration: Json | null
          name: string
          updated_at: string
        }
        Insert: {
          bucket_id: string
          created_at?: string
          data_type: string
          dimension: number
          distance_metric: string
          id?: string
          metadata_configuration?: Json | null
          name: string
          updated_at?: string
        }
        Update: {
          bucket_id?: string
          created_at?: string
          data_type?: string
          dimension?: number
          distance_metric?: string
          id?: string
          metadata_configuration?: Json | null
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vector_indexes_bucket_id_fkey"
            columns: ["bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets_vectors"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      allow_any_operation: {
        Args: { expected_operations: string[] }
        Returns: boolean
      }
      allow_only_operation: {
        Args: { expected_operation: string }
        Returns: boolean
      }
      can_insert_object: {
        Args: { bucketid: string; metadata: Json; name: string; owner: string }
        Returns: undefined
      }
      extension: { Args: { name: string }; Returns: string }
      filename: { Args: { name: string }; Returns: string }
      foldername: { Args: { name: string }; Returns: string[] }
      get_common_prefix: {
        Args: { p_delimiter: string; p_key: string; p_prefix: string }
        Returns: string
      }
      get_size_by_bucket: {
        Args: never
        Returns: {
          bucket_id: string
          size: number
        }[]
      }
      list_multipart_uploads_with_delimiter: {
        Args: {
          bucket_id: string
          delimiter_param: string
          max_keys?: number
          next_key_token?: string
          next_upload_token?: string
          prefix_param: string
        }
        Returns: {
          created_at: string
          id: string
          key: string
        }[]
      }
      list_objects_with_delimiter: {
        Args: {
          _bucket_id: string
          delimiter_param: string
          max_keys?: number
          next_token?: string
          prefix_param: string
          sort_order?: string
          start_after?: string
        }
        Returns: {
          created_at: string
          id: string
          last_accessed_at: string
          metadata: Json
          name: string
          updated_at: string
        }[]
      }
      operation: { Args: never; Returns: string }
      search: {
        Args: {
          bucketname: string
          levels?: number
          limits?: number
          offsets?: number
          prefix: string
          search?: string
          sortcolumn?: string
          sortorder?: string
        }
        Returns: {
          created_at: string
          id: string
          last_accessed_at: string
          metadata: Json
          name: string
          updated_at: string
        }[]
      }
      search_by_timestamp: {
        Args: {
          p_bucket_id: string
          p_level: number
          p_limit: number
          p_prefix: string
          p_sort_column: string
          p_sort_column_after: string
          p_sort_order: string
          p_start_after: string
        }
        Returns: {
          created_at: string
          id: string
          key: string
          last_accessed_at: string
          metadata: Json
          name: string
          updated_at: string
        }[]
      }
      search_v2: {
        Args: {
          bucket_name: string
          levels?: number
          limits?: number
          prefix: string
          sort_column?: string
          sort_column_after?: string
          sort_order?: string
          start_after?: string
        }
        Returns: {
          created_at: string
          id: string
          key: string
          last_accessed_at: string
          metadata: Json
          name: string
          updated_at: string
        }[]
      }
    }
    Enums: {
      buckettype: "STANDARD" | "ANALYTICS" | "VECTOR"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
  storage: {
    Enums: {
      buckettype: ["STANDARD", "ANALYTICS", "VECTOR"],
    },
  },
} as const

