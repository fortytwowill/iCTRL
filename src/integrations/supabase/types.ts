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
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      categories: {
        Row: {
          created_at: string
          id: string
          name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      items: {
        Row: {
          abc_curve: Database["public"]["Enums"]["abc_classification"] | null
          amount: number
          category: string | null
          created_at: string
          description: string
          vendor_code: string | null
          vendor_id: string | null
          initial_quantity: number | null
          item_code: string
          organization_id: string | null
          optimal_inventory: number | null
          restock_level: number | null
          unit_value: number | null
          updated_at: string
          location_id: string | null
        }
        Insert: {
          abc_curve?: Database["public"]["Enums"]["abc_classification"] | null
          amount?: number
          category?: string | null
          created_at?: string
          description: string
          vendor_code?: string | null
          vendor_id?: string | null
          initial_quantity?: number | null
          item_code: string
          organization_id?: string | null
          optimal_inventory?: number | null
          restock_level?: number | null
          unit_value?: number | null
          location_id?: string | null
          updated_at?: string
        }
        Update: {
          abc_curve?: Database["public"]["Enums"]["abc_classification"] | null
          amount?: number
          category?: string | null
          created_at?: string
          description?: string
          vendor_code?: string | null
          vendor_id?: string | null
          initial_quantity?: number | null
          item_code?: string
          organization_id?: string | null
          optimal_inventory?: number | null
          restock_level?: number | null
          location_id?: string | null
          unit_value?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "items_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      legal_document_versions: {
        Row: {
          body_markdown: string
          created_at: string
          document_key: string
          effective_at: string
          id: string
          is_active: boolean
          summary_bullets: Json
          title: string
          updated_at: string
          version: string
        }
        Insert: {
          body_markdown: string
          created_at?: string
          document_key: string
          effective_at?: string
          id?: string
          is_active?: boolean
          summary_bullets?: Json
          title: string
          updated_at?: string
          version: string
        }
        Update: {
          body_markdown?: string
          created_at?: string
          document_key?: string
          effective_at?: string
          id?: string
          is_active?: boolean
          summary_bullets?: Json
          title?: string
          updated_at?: string
          version?: string
        }
        Relationships: []
      }
      vendors: {
        Row: {
          contact_info: string | null
          created_at: string
          id: string
          name: string
          organization_id: string
          updated_at: string
        }
        Insert: {
          contact_info?: string | null
          created_at?: string
          id?: string
          name: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          contact_info?: string | null
          created_at?: string
          id?: string
          name?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendors_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          }
        ]
      }
      organizations: {
        Row: {
          billing_owner_user_id: string | null
          created_at: string
          id: string
          name: string
          subscription_status: string
          trial_ends_at: string | null
          updated_at: string
        }
        Insert: {
          billing_owner_user_id?: string | null
          created_at?: string
          id?: string
          name: string
          subscription_status?: string
          trial_ends_at?: string | null
          updated_at?: string
        }
        Update: {
          billing_owner_user_id?: string | null
          created_at?: string
          id?: string
          name?: string
          subscription_status?: string
          trial_ends_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      plan_limits: {
        Row: {
          plan: string
          max_users: number | null
          max_items: number | null
          max_locations: number | null
          user_roles: boolean
          api_access: boolean
        }
        Insert: {
          plan: string
          max_users?: number | null
          max_items?: number | null
          max_locations?: number | null
          user_roles?: boolean
          api_access?: boolean
        }
        Update: {
          plan?: string
          max_users?: number | null
          max_items?: number | null
          max_locations?: number | null
          user_roles?: boolean
          api_access?: boolean
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          cancel_at_period_end: boolean
          id: string
          current_period_start: string | null
          current_period_end: string | null
          created_at: string
          migration_addon_status: string | null
          migration_addon_tier: string | null
          migration_addon_items: number | null
          organization_id: string
          pending_downgrade_effective_at: string | null
          pending_downgrade_plan: string | null
          plan: string
          status: string
          stripe_customer_id: string | null
          stripe_schedule_id: string | null
          stripe_subscription_id: string | null
          trial_ends_at: string | null
          updated_at: string
        }
        Insert: {
          cancel_at_period_end?: boolean
          current_period_end?: string | null
          current_period_start?: string | null
          created_at?: string
          id?: string
          migration_addon_status?: string | null
          migration_addon_tier?: string | null
          migration_addon_items?: number | null
          organization_id: string
          pending_downgrade_effective_at?: string | null
          pending_downgrade_plan?: string | null
          plan?: string
          status?: string
          stripe_customer_id?: string | null
          stripe_schedule_id?: string | null
          stripe_subscription_id?: string | null
          trial_ends_at?: string | null
          updated_at?: string
        }
        Update: {
          cancel_at_period_end?: boolean
          current_period_end?: string | null
          current_period_start?: string | null
          created_at?: string
          id?: string
          migration_addon_status?: string | null
          migration_addon_tier?: string | null
          migration_addon_items?: number | null
          organization_id?: string
          pending_downgrade_effective_at?: string | null
          pending_downgrade_plan?: string | null
          plan?: string
          status?: string
          stripe_customer_id?: string | null
          stripe_schedule_id?: string | null
          stripe_subscription_id?: string | null
          trial_ends_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          }
        ]
      }
      user_legal_acceptances: {
        Row: {
          acceptance_source: string
          accepted_at: string
          created_at: string
          document_version_id: string
          email_snapshot: string | null
          id: string
          ip_address: string | null
          organization_id_snapshot: string | null
          role_snapshot: Database["public"]["Enums"]["user_role"] | null
          user_agent: string | null
          user_id: string
        }
        Insert: {
          acceptance_source?: string
          accepted_at?: string
          created_at?: string
          document_version_id: string
          email_snapshot?: string | null
          id?: string
          ip_address?: string | null
          organization_id_snapshot?: string | null
          role_snapshot?: Database["public"]["Enums"]["user_role"] | null
          user_agent?: string | null
          user_id: string
        }
        Update: {
          acceptance_source?: string
          accepted_at?: string
          created_at?: string
          document_version_id?: string
          email_snapshot?: string | null
          id?: string
          ip_address?: string | null
          organization_id_snapshot?: string | null
          role_snapshot?: Database["public"]["Enums"]["user_role"] | null
          user_agent?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_legal_acceptances_document_version_id_fkey"
            columns: ["document_version_id"]
            isOneToOne: false
            referencedRelation: "legal_document_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_legal_acceptances_organization_id_snapshot_fkey"
            columns: ["organization_id_snapshot"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_legal_acceptances_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          }
        ]
      }
      profiles: {
        Row: {
          created_at: string
          deleted_at: string | null
          full_name: string | null
          id: string
          is_platform_admin: boolean
          label_format: Json | null
          organization_id: string | null
          role: Database["public"]["Enums"]["user_role"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          full_name?: string | null
          id: string
          is_platform_admin?: boolean
          label_format?: Json | null
          organization_id?: string | null
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          full_name?: string | null
          id?: string
          is_platform_admin?: boolean
          label_format?: Json | null
          organization_id?: string | null
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_id_fkey"
            columns: ["id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          }
        ]
      }
      projects: {
        Row: {
          created_at: string
          is_active: boolean
          project_id: string
          project_name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          is_active?: boolean
          project_id?: string
          project_name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          is_active?: boolean
          project_id?: string
          project_name?: string
          updated_at?: string
        }
        Relationships: []
      }
      settings: {
        Row: {
          created_at: string
          id: string
          key: string
          organization_id: string | null
          updated_at: string
          value: Json
        }
        Insert: {
          created_at?: string
          id?: string
          key: string
          organization_id?: string | null
          updated_at?: string
          value?: Json
        }
        Update: {
          created_at?: string
          id?: string
          key?: string
          organization_id?: string | null
          updated_at?: string
          value?: Json
        }
        Relationships: []
      }
      transaction_logs: {
        Row: {
          created_at: string
          entry_type: Database["public"]["Enums"]["entry_type"] | null
          id: string
          item_code: string
          user_id: string | null
          project_id: string | null
          quantity: number
          transaction_type: string
        }
        Insert: {
          created_at?: string
          entry_type?: Database["public"]["Enums"]["entry_type"] | null
          id?: string
          item_code: string
          user_id?: string | null
          project_id?: string | null
          quantity?: number
          transaction_type?: string
        }
        Update: {
          created_at?: string
          entry_type?: Database["public"]["Enums"]["entry_type"] | null
          id?: string
          item_code?: string
          user_id?: string | null
          project_id?: string | null
          quantity?: number
          transaction_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "transaction_logs_item_code_fkey"
            columns: ["item_code"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["item_code"]
          },
          {
            foreignKeyName: "transaction_logs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transaction_logs_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["project_id"]
          }
        ]
      }
      organization_invitations: {
        Row: {
          id: string
          organization_id: string
          invited_by: string
          email: string
          token: string
          role: string
          status: string
          expires_at: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          invited_by: string
          email: string
          token: string
          role?: string
          status?: string
          expires_at: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          organization_id?: string
          invited_by?: string
          email?: string
          token?: string
          role?: string
          status?: string
          expires_at?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_invitations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_invitations_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          }
        ]
      }
      purchase_orders: {
        Row: {
          id: string
          organization_id: string
          po_number: string
          vendor_id: string | null
          status: string
          order_date: string
          expected_delivery: string | null
          total_amount: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          organization_id?: string
          po_number: string
          vendor_id?: string | null
          status?: string
          order_date?: string
          expected_delivery?: string | null
          total_amount?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          organization_id?: string
          po_number?: string
          vendor_id?: string | null
          status?: string
          order_date?: string
          expected_delivery?: string | null
          total_amount?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_orders_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          }
        ]
      }
      po_line_items: {
        Row: {
          id: string
          purchase_order_id: string
          item_code: string
          quantity: number
          unit_price: number
          received_quantity: number
        }
        Insert: {
          id?: string
          purchase_order_id: string
          item_code: string
          quantity: number
          unit_price: number
          received_quantity?: number
        }
        Update: {
          id?: string
          purchase_order_id?: string
          item_code?: string
          quantity?: number
          unit_price?: number
          received_quantity?: number
        }
        Relationships: [
          {
            foreignKeyName: "po_line_items_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_line_items_item_code_fkey"
            columns: ["item_code"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["item_code"]
          }
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      get_user_role: {
        Args: Record<PropertyKey, never>
        Returns: Database["public"]["Enums"]["user_role"]
      }
      is_platform_admin: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      get_current_organization_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      update_user_role: {
        Args: {
          target_user_id: string
          new_role: Database["public"]["Enums"]["user_role"]
        }
        Returns: void
      }
      get_organization_users: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          full_name: string | null
          email: string
          role: Database["public"]["Enums"]["user_role"]
          created_at: string
          updated_at: string
        }[]
      }
      get_subscription_status: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_trial_ends_at: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_effective_plan: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_required_terms_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          accepted_at: string | null
          body_markdown: string | null
          document_id: string | null
          document_key: string | null
          effective_at: string | null
          needs_acceptance: boolean
          summary_bullets: Json
          title: string | null
          version: string | null
        }[]
      }
      get_limit_enforcement_plan: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_limit_enforcement_plan_for_org: {
        Args: { p_org_id: string }
        Returns: string
      }
      admin_set_trial_end_date: {
        Args: { p_organization_id: string; p_trial_ends_at: string }
        Returns: Json
      }
      get_org_subscription: {
        Args: Record<PropertyKey, never>
        Returns: {
          plan: string
          status: string
          trial_ends_at: string | null
          current_period_end: string | null
          cancel_at_period_end: boolean
          migration_addon_status: string | null
          migration_addon_tier: string | null
          pending_downgrade_plan: string | null
          pending_downgrade_effective_at: string | null
        }[]
      }
      start_trial: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      can_write: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      checkout_item: {
        Args: {
          p_item_code: string
          p_quantity: number
          p_project_id: string
        }
        Returns: Json
      }
      checkout_items_batch: {
        Args: {
          p_items: Json
          p_project_id: string
        }
        Returns: Json
      }
      return_item: {
        Args: {
          p_item_code: string
          p_project_id: string
          p_quantity: number
        }
        Returns: Json
      }
      update_transaction_log: {
        Args: {
          p_log_id: string
          p_item_code: string
          p_project_id: string | null
          p_quantity: number
          p_transaction_type: string
          p_entry_type?: string | null
          p_created_at?: string | null
          p_item_category?: string | null
        }
        Returns: Json
      }
      check_organization_name_exists: {
        Args: { p_org_name: string }
        Returns: { org_exists: boolean }[]
      }
      invite_user: {
        Args: {
          p_email: string
          p_organization_id: string
          p_role?: string
        }
        Returns: { invitation_id: string; token: string }[]
      }
      get_organization_invitations: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          email: string
          role: string
          status: string
          expires_at: string
          created_at: string
          invited_by_name: string | null
        }[]
      }
      delete_invitation: {
        Args: { p_invitation_id: string }
        Returns: void
      }
      admin_list_accounts: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_get_statistics: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_debug_auth: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_extend_trial: {
        Args: { p_organization_id: string; p_days: number }
        Returns: void
      }
      admin_delete_account: {
        Args: { p_user_id: string }
        Returns: Json
      }
      admin_free_account: {
        Args: { p_organization_id: string }
        Returns: void
      }
      admin_list_platform_admins: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_promote_to_platform_admin: {
        Args: { p_user_id: string }
        Returns: void
      }
      admin_promote_by_email: {
        Args: { p_email: string }
        Returns: void
      }
      admin_delete_platform_admin: {
        Args: { p_user_id: string }
        Returns: void
      }
      admin_list_organizations: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_delete_organization: {
        Args: { p_organization_id: string }
        Returns: void
      }
    }
    Enums: {
      abc_classification: "A" | "B" | "C"
      entry_type: "added_item" | "restock" | "checkout" | "return"
      user_role: "admin" | "user" | "master_admin" | "read_only" | "platform_admin"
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
    Enums: {
      abc_classification: ["A", "B", "C"],
      entry_type: ["added_item", "restock", "checkout", "return"],
      user_role: ["admin", "user", "master_admin", "read_only", "platform_admin"],
    },
  },
} as const

// Invitation types
export interface OrganizationInvitation {
  id: string
  email: string
  role: string
  // status is a free-text column in the live schema and get_organization_invitations
  // returns text; callers compare against "pending" explicitly.
  status: string
  expires_at: string
  created_at: string
  invited_by_name: string | null
}
