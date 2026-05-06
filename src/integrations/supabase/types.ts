export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      chapter_sessions: {
        Row: {
          avg_wpm: number
          chapter_id: string
          completion_percentage: number
          created_at: string
          ended_at: string
          id: string
          started_at: string
          user_id: string
          words_read: number
        }
        Insert: {
          avg_wpm?: number
          chapter_id: string
          completion_percentage?: number
          created_at?: string
          ended_at: string
          id?: string
          started_at: string
          user_id: string
          words_read?: number
        }
        Update: {
          avg_wpm?: number
          chapter_id?: string
          completion_percentage?: number
          created_at?: string
          ended_at?: string
          id?: string
          started_at?: string
          user_id?: string
          words_read?: number
        }
        Relationships: []
      }
      chapters: {
        Row: {
          chapter_number: number
          completed_at: string | null
          created_at: string
          detection_method: string
          document_id: string
          end_position: number
          id: string
          is_bookmarked: boolean
          is_in_queue: boolean
          queue_order: number
          start_position: number
          status: string
          title: string
          user_id: string
          word_count: number
        }
        Insert: {
          chapter_number: number
          completed_at?: string | null
          created_at?: string
          detection_method?: string
          document_id: string
          end_position?: number
          id?: string
          is_bookmarked?: boolean
          is_in_queue?: boolean
          queue_order?: number
          start_position?: number
          status?: string
          title: string
          user_id: string
          word_count?: number
        }
        Update: {
          chapter_number?: number
          completed_at?: string | null
          created_at?: string
          detection_method?: string
          document_id?: string
          end_position?: number
          id?: string
          is_bookmarked?: boolean
          is_in_queue?: boolean
          queue_order?: number
          start_position?: number
          status?: string
          title?: string
          user_id?: string
          word_count?: number
        }
        Relationships: []
      }
      documents: {
        Row: {
          author: string | null
          cleaned_content: string | null
          content: string | null
          cover_url: string | null
          created_at: string
          format: string
          id: string
          last_read_at: string | null
          position: number
          quiz: Json | null
          source_url: string | null
          storage_path: string | null
          summary: string | null
          title: string
          user_id: string
          word_count: number
        }
        Insert: {
          author?: string | null
          cleaned_content?: string | null
          content?: string | null
          cover_url?: string | null
          created_at?: string
          format?: string
          id?: string
          last_read_at?: string | null
          position?: number
          quiz?: Json | null
          source_url?: string | null
          storage_path?: string | null
          summary?: string | null
          title: string
          user_id: string
          word_count?: number
        }
        Update: {
          author?: string | null
          cleaned_content?: string | null
          content?: string | null
          cover_url?: string | null
          created_at?: string
          format?: string
          id?: string
          last_read_at?: string | null
          position?: number
          quiz?: Json | null
          source_url?: string | null
          storage_path?: string | null
          summary?: string | null
          title?: string
          user_id?: string
          word_count?: number
        }
        Relationships: []
      }
      highlights: {
        Row: {
          chapter_id: string | null
          created_at: string
          document_id: string
          id: string
          note: string | null
          position: number | null
          text: string
          user_id: string
        }
        Insert: {
          chapter_id?: string | null
          created_at?: string
          document_id: string
          id?: string
          note?: string | null
          position?: number | null
          text: string
          user_id: string
        }
        Update: {
          chapter_id?: string | null
          created_at?: string
          document_id?: string
          id?: string
          note?: string | null
          position?: number | null
          text?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "highlights_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          default_wpm: number
          display_name: string | null
          id: string
          last_read_date: string | null
          level: number
          settings: Json
          streak_count: number
          streak_freezes: number
          updated_at: string
          user_id: string
          xp: number
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          default_wpm?: number
          display_name?: string | null
          id?: string
          last_read_date?: string | null
          level?: number
          settings?: Json
          streak_count?: number
          streak_freezes?: number
          updated_at?: string
          user_id: string
          xp?: number
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          default_wpm?: number
          display_name?: string | null
          id?: string
          last_read_date?: string | null
          level?: number
          settings?: Json
          streak_count?: number
          streak_freezes?: number
          updated_at?: string
          user_id?: string
          xp?: number
        }
        Relationships: []
      }
      reading_sessions: {
        Row: {
          avg_wpm: number
          created_at: string
          document_id: string | null
          ended_at: string
          id: string
          started_at: string
          user_id: string
          words_read: number
        }
        Insert: {
          avg_wpm?: number
          created_at?: string
          document_id?: string | null
          ended_at: string
          id?: string
          started_at: string
          user_id: string
          words_read?: number
        }
        Update: {
          avg_wpm?: number
          created_at?: string
          document_id?: string | null
          ended_at?: string
          id?: string
          started_at?: string
          user_id?: string
          words_read?: number
        }
        Relationships: [
          {
            foreignKeyName: "reading_sessions_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      streak_history: {
        Row: {
          date: string
          freeze_used: boolean
          id: string
          user_id: string
          words_read: number
        }
        Insert: {
          date: string
          freeze_used?: boolean
          id?: string
          user_id: string
          words_read?: number
        }
        Update: {
          date?: string
          freeze_used?: boolean
          id?: string
          user_id?: string
          words_read?: number
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      [_ in never]: never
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
