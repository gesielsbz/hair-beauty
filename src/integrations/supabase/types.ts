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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      access_bootstrap: {
        Row: {
          claimed_at: string
          claimed_by: string
          singleton: boolean
        }
        ComputedFields: never
        Insert: {
          claimed_at?: string
          claimed_by: string
          singleton?: boolean
        }
        Update: {
          claimed_at?: string
          claimed_by?: string
          singleton?: boolean
        }
        Relationships: []
      }
      appointments: {
        Row: {
          cancellation_reason: string | null
          cancelled_at: string | null
          created_at: string
          created_by: string | null
          customer_id: string
          customer_notes: string | null
          end_at: string
          id: string
          internal_notes: string | null
          occupied: unknown
          professional_id: string
          service_id: string
          source: Database["public"]["Enums"]["appointment_source"]
          start_at: string
          status: Database["public"]["Enums"]["appointment_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cancellation_reason?: string | null
          cancelled_at?: string | null
          created_at?: string
          created_by?: string | null
          customer_id: string
          customer_notes?: string | null
          end_at: string
          id?: string
          internal_notes?: string | null
          occupied: unknown
          professional_id: string
          service_id: string
          source?: Database["public"]["Enums"]["appointment_source"]
          start_at: string
          status?: Database["public"]["Enums"]["appointment_status"]
          updated_at?: string
        }
        Update: {
          cancellation_reason?: string | null
          cancelled_at?: string | null
          created_at?: string
          created_by?: string | null
          customer_id?: string
          customer_notes?: string | null
          end_at?: string
          id?: string
          internal_notes?: string | null
          occupied?: unknown
          professional_id?: string
          service_id?: string
          source?: Database["public"]["Enums"]["appointment_source"]
          start_at?: string
          status?: Database["public"]["Enums"]["appointment_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointments_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_professional_id_fkey"
            columns: ["professional_id"]
            isOneToOne: false
            referencedRelation: "professionals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_user_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string
          id: string
          metadata: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: string
          metadata?: NonNullable<Json>
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: string
          metadata?: NonNullable<Json>
        }
        Relationships: []
      }
      availability_blocks: {
        Row: {
          created_at: string
          created_by: string | null
          end_at: string
          id: string
          professional_id: string
          reason: string | null
          start_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          end_at: string
          id?: string
          professional_id: string
          reason?: string | null
          start_at: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          end_at?: string
          id?: string
          professional_id?: string
          reason?: string | null
          start_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "availability_blocks_professional_id_fkey"
            columns: ["professional_id"]
            isOneToOne: false
            referencedRelation: "professionals"
            referencedColumns: ["id"]
          },
        ]
      }
      business_settings: {
        Row: {
          address: string | null
          booking_rules: NonNullable<Json>
          business_name: string
          created_at: string
          holidays: string[]
          id: string
          logo_url: string | null
          notification_settings: NonNullable<Json>
          opening_rules: NonNullable<Json>
          phone: string | null
          singleton: boolean
          timezone: string
          updated_at: string
          whatsapp: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          booking_rules?: NonNullable<Json>
          business_name?: string
          created_at?: string
          holidays?: string[]
          id?: string
          logo_url?: string | null
          notification_settings?: NonNullable<Json>
          opening_rules?: NonNullable<Json>
          phone?: string | null
          singleton?: boolean
          timezone?: string
          updated_at?: string
          whatsapp?: string | null
        }
        Update: {
          address?: string | null
          booking_rules?: NonNullable<Json>
          business_name?: string
          created_at?: string
          holidays?: string[]
          id?: string
          logo_url?: string | null
          notification_settings?: NonNullable<Json>
          opening_rules?: NonNullable<Json>
          phone?: string | null
          singleton?: boolean
          timezone?: string
          updated_at?: string
          whatsapp?: string | null
        }
        Relationships: []
      }
      connect_whatsapp_inbox: {
        Row: {
          error: string | null
          event_key: string
          id: string
          payload: NonNullable<Json>
          phone: string | null
          processed_at: string | null
          received_at: string
          started_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          error?: string | null
          event_key: string
          id?: string
          payload: NonNullable<Json>
          phone?: string | null
          processed_at?: string | null
          received_at?: string
          started_at?: string | null
          status?: string
        }
        Update: {
          error?: string | null
          event_key?: string
          id?: string
          payload?: NonNullable<Json>
          phone?: string | null
          processed_at?: string | null
          received_at?: string
          started_at?: string | null
          status?: string
        }
        Relationships: []
      }
      connect_whatsapp_outbox: {
        Row: {
          body: string
          claim_token: string | null
          claimed_at: string | null
          created_at: string
          error: string | null
          expires_at: string
          id: string
          notification_job_id: string | null
          phone: string
          remote_id: string | null
          status: string
          status_times: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          body: string
          claim_token?: string | null
          claimed_at?: string | null
          created_at?: string
          error?: string | null
          expires_at?: string
          id?: string
          notification_job_id?: string | null
          phone: string
          remote_id?: string | null
          status?: string
          status_times?: NonNullable<Json>
        }
        Update: {
          body?: string
          claim_token?: string | null
          claimed_at?: string | null
          created_at?: string
          error?: string | null
          expires_at?: string
          id?: string
          notification_job_id?: string | null
          phone?: string
          remote_id?: string | null
          status?: string
          status_times?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "connect_whatsapp_outbox_notification_job_id_fkey"
            columns: ["notification_job_id"]
            isOneToOne: false
            referencedRelation: "notification_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      connect_whatsapp_state: {
        Row: {
          connection_snapshot: Json | null
          connection_status: string
          enabled: boolean
          last_seen_at: string | null
          link_request: Json | null
          singleton: boolean
        }
        ComputedFields: never
        Insert: {
          connection_snapshot?: Json | null
          connection_status?: string
          enabled?: boolean
          last_seen_at?: string | null
          link_request?: Json | null
          singleton?: boolean
        }
        Update: {
          connection_snapshot?: Json | null
          connection_status?: string
          enabled?: boolean
          last_seen_at?: string | null
          link_request?: Json | null
          singleton?: boolean
        }
        Relationships: []
      }
      customers: {
        Row: {
          active: boolean
          consent_at: string | null
          created_at: string
          email: string | null
          full_name: string
          id: string
          marketing_consent: boolean
          notes: string | null
          phone_e164: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          consent_at?: string | null
          created_at?: string
          email?: string | null
          full_name: string
          id?: string
          marketing_consent?: boolean
          notes?: string | null
          phone_e164: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          consent_at?: string | null
          created_at?: string
          email?: string | null
          full_name?: string
          id?: string
          marketing_consent?: boolean
          notes?: string | null
          phone_e164?: string
          updated_at?: string
        }
        Relationships: []
      }
      notification_jobs: {
        Row: {
          appointment_id: string
          attempts: number
          created_at: string
          id: string
          idempotency_key: string
          last_error: string | null
          notification_type: string
          scheduled_at: string
          sent_at: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          appointment_id: string
          attempts?: number
          created_at?: string
          id?: string
          idempotency_key: string
          last_error?: string | null
          notification_type: string
          scheduled_at: string
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          appointment_id?: string
          attempts?: number
          created_at?: string
          id?: string
          idempotency_key?: string
          last_error?: string | null
          notification_type?: string
          scheduled_at?: string
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_jobs_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
        ]
      }
      professional_media: {
        Row: {
          created_at: string
          id: string
          kind: string
          professional_id: string
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          professional_id: string
          storage_path: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          professional_id?: string
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "professional_media_professional_id_fkey"
            columns: ["professional_id"]
            isOneToOne: false
            referencedRelation: "professionals"
            referencedColumns: ["id"]
          },
        ]
      }
      professional_portfolio: {
        Row: {
          caption: string
          created_at: string
          id: string
          professional_id: string
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          caption?: string
          created_at?: string
          id?: string
          professional_id: string
          storage_path: string
        }
        Update: {
          caption?: string
          created_at?: string
          id?: string
          professional_id?: string
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "professional_portfolio_professional_id_fkey"
            columns: ["professional_id"]
            isOneToOne: false
            referencedRelation: "professionals"
            referencedColumns: ["id"]
          },
        ]
      }
      professional_services: {
        Row: {
          professional_id: string
          service_id: string
        }
        ComputedFields: never
        Insert: {
          professional_id: string
          service_id: string
        }
        Update: {
          professional_id?: string
          service_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "professional_services_professional_id_fkey"
            columns: ["professional_id"]
            isOneToOne: false
            referencedRelation: "professionals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "professional_services_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      professionals: {
        Row: {
          active: boolean
          bio: string | null
          cover_url: string | null
          created_at: string
          full_name: string
          id: string
          online_booking: boolean
          phone: string | null
          photo_url: string | null
          profile_id: string | null
          slug: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          bio?: string | null
          cover_url?: string | null
          created_at?: string
          full_name: string
          id?: string
          online_booking?: boolean
          phone?: string | null
          photo_url?: string | null
          profile_id?: string | null
          slug?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          bio?: string | null
          cover_url?: string | null
          created_at?: string
          full_name?: string
          id?: string
          online_booking?: boolean
          phone?: string | null
          photo_url?: string | null
          profile_id?: string | null
          slug?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "professionals_profile_fk"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          active: boolean
          created_at: string
          full_name: string
          id: string
          professional_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          full_name?: string
          id: string
          professional_id?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          full_name?: string
          id?: string
          professional_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_professional_id_fkey"
            columns: ["professional_id"]
            isOneToOne: false
            referencedRelation: "professionals"
            referencedColumns: ["id"]
          },
        ]
      }
      services: {
        Row: {
          active: boolean
          buffer_after_minutes: number
          buffer_before_minutes: number
          created_at: string
          description: string | null
          duration_minutes: number
          id: string
          name: string
          price_cents: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          buffer_after_minutes?: number
          buffer_before_minutes?: number
          created_at?: string
          description?: string | null
          duration_minutes: number
          id?: string
          name: string
          price_cents?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          buffer_after_minutes?: number
          buffer_before_minutes?: number
          created_at?: string
          description?: string | null
          duration_minutes?: number
          id?: string
          name?: string
          price_cents?: number
          updated_at?: string
        }
        Relationships: []
      }
      staff_provisioning_requests: {
        Row: {
          email: string
          expires_at: string
          requested_by: string
          token: string
        }
        ComputedFields: never
        Insert: {
          email: string
          expires_at?: string
          requested_by: string
          token?: string
        }
        Update: {
          email?: string
          expires_at?: string
          requested_by?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_provisioning_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      whatsapp_conversations: {
        Row: {
          context: NonNullable<Json>
          created_at: string
          customer_id: string | null
          expires_at: string | null
          id: string
          is_test: boolean
          last_inbound_at: string | null
          last_message_at: string | null
          phone_e164: string
          state: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          context?: NonNullable<Json>
          created_at?: string
          customer_id?: string | null
          expires_at?: string | null
          id?: string
          is_test?: boolean
          last_inbound_at?: string | null
          last_message_at?: string | null
          phone_e164: string
          state?: string
          updated_at?: string
        }
        Update: {
          context?: NonNullable<Json>
          created_at?: string
          customer_id?: string | null
          expires_at?: string | null
          id?: string
          is_test?: boolean
          last_inbound_at?: string | null
          last_message_at?: string | null
          phone_e164?: string
          state?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_conversations_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_messages: {
        Row: {
          content_summary: string | null
          conversation_id: string | null
          created_at: string
          delivery_status: string
          direction: string
          error_code: string | null
          id: string
          is_test: boolean
          message_type: string
          provider_message_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          content_summary?: string | null
          conversation_id?: string | null
          created_at?: string
          delivery_status?: string
          direction: string
          error_code?: string | null
          id?: string
          is_test?: boolean
          message_type?: string
          provider_message_id?: string | null
          updated_at?: string
        }
        Update: {
          content_summary?: string | null
          conversation_id?: string | null
          created_at?: string
          delivery_status?: string
          direction?: string
          error_code?: string | null
          id?: string
          is_test?: boolean
          message_type?: string
          provider_message_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_webhook_events: {
        Row: {
          attempts: number
          delivery_id: string
          event: string
          id: string
          payload: NonNullable<Json>
          processed_at: string | null
          processing_error: string | null
          received_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          delivery_id: string
          event: string
          id?: string
          payload: NonNullable<Json>
          processed_at?: string | null
          processing_error?: string | null
          received_at?: string
        }
        Update: {
          attempts?: number
          delivery_id?: string
          event?: string
          id?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          processing_error?: string | null
          received_at?: string
        }
        Relationships: []
      }
      working_hours: {
        Row: {
          active: boolean
          break_end: string | null
          break_start: string | null
          end_time: string
          id: string
          professional_id: string
          start_time: string
          weekday: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          break_end?: string | null
          break_start?: string | null
          end_time: string
          id?: string
          professional_id: string
          start_time: string
          weekday: number
        }
        Update: {
          active?: boolean
          break_end?: string | null
          break_start?: string | null
          end_time?: string
          id?: string
          professional_id?: string
          start_time?: string
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "working_hours_professional_id_fkey"
            columns: ["professional_id"]
            isOneToOne: false
            referencedRelation: "professionals"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      appointment_contacts: {
        Args: { _ids: string[] }
        Returns: {
          full_name: string
          id: string
          phone_e164: string
        }[]
      }
      begin_staff_provisioning: { Args: { _email: string }; Returns: string }
      book_appointment: {
        Args: {
          _customer: string
          _customer_notes?: string
          _internal_notes?: string
          _professional: string
          _service: string
          _source?: Database["public"]["Enums"]["appointment_source"]
          _start: string
          _status?: Database["public"]["Enums"]["appointment_status"]
        }
        Returns: Json
      }
      cancel_staff_provisioning: {
        Args: { _token: string }
        Returns: undefined
      }
      check_slot: {
        Args: {
          _ignore?: string
          _professional: string
          _service: string
          _start: string
        }
        Returns: string
      }
      claim_connect_whatsapp_inbound: {
        Args: Record<PropertyKey, never>
        Returns: {
          error: string | null
          event_key: string
          id: string
          payload: NonNullable<Json>
          phone: string | null
          processed_at: string | null
          received_at: string
          started_at: string | null
          status: string
        }[]
        SetofOptions: {
          from: "*"
          to: "connect_whatsapp_inbox"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_connect_whatsapp_link: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      claim_connect_whatsapp_send: {
        Args: Record<PropertyKey, never>
        Returns: {
          body: string
          claim_token: string | null
          claimed_at: string | null
          created_at: string
          error: string | null
          expires_at: string
          id: string
          notification_job_id: string | null
          phone: string
          remote_id: string | null
          status: string
          status_times: NonNullable<Json>
        }[]
        SetofOptions: {
          from: "*"
          to: "connect_whatsapp_outbox"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      connect_pending_reminder_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      current_professional_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      finish_connect_whatsapp_send: {
        Args: {
          _at?: string
          _claim: string
          _error?: string
          _id: string
          _remote?: string
          _status: string
        }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      initial_access_available: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      is_staff: { Args: { _user_id: string }; Returns: boolean }
      lock_professional_agenda: {
        Args: { _professional: string }
        Returns: undefined
      }
      manage_staff_access: {
        Args: {
          _active: boolean
          _creating?: boolean
          _full_name?: string
          _id: string
          _professional: string
          _role: Database["public"]["Enums"]["app_role"]
        }
        Returns: boolean
      }
      portfolio_is_public: { Args: { _professional: string }; Returns: boolean }
      public_available_slots: {
        Args: { _date: string; _service: string; _slug: string }
        Returns: string[]
      }
      public_book: {
        Args: {
          _name: string
          _notes?: string
          _phone: string
          _service: string
          _slug: string
          _start: string
        }
        Returns: Json
      }
      public_media_file: {
        Args: { _id: string }
        Returns: {
          storage_path: string
        }[]
      }
      public_professional_list: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      public_professional_page: { Args: { _slug: string }; Returns: Json }
      reconcile_connect_whatsapp_message: {
        Args: { _id: string }
        Returns: boolean
      }
      reschedule_appointment: {
        Args: { _id: string; _start: string }
        Returns: Json
      }
      search_booking_customers: {
        Args: { _query: string }
        Returns: {
          full_name: string
          id: string
          phone_e164: string
        }[]
      }
      set_appointment_status: {
        Args: {
          _id: string
          _reason?: string
          _status: Database["public"]["Enums"]["appointment_status"]
        }
        Returns: Json
      }
      slot_allowed_for_caller: {
        Args: { _professional: string }
        Returns: boolean
      }
      slugify: { Args: { _t: string }; Returns: string }
    }
    Enums: {
      app_role: "admin" | "professional"
      appointment_source: "admin" | "whatsapp" | "online"
      appointment_status:
        | "pending"
        | "confirmed"
        | "cancelled"
        | "completed"
        | "no_show"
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
  public: {
    Enums: {
      app_role: ["admin", "professional"],
      appointment_source: ["admin", "whatsapp", "online"],
      appointment_status: [
        "pending",
        "confirmed",
        "cancelled",
        "completed",
        "no_show",
      ],
    },
  },
} as const
