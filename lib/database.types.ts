export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: '17.1';
  };
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      answer_cache: {
        Row: {
          answer: string;
          created_at: string;
          embedding: string;
          hit_count: number;
          id: number;
          last_hit_at: string | null;
          model: string;
          sources_key: string;
        };
        ComputedFields: never;
        Insert: {
          answer: string;
          created_at?: string;
          embedding: string;
          hit_count?: number;
          id?: never;
          last_hit_at?: string | null;
          model: string;
          sources_key: string;
        };
        Update: {
          answer?: string;
          created_at?: string;
          embedding?: string;
          hit_count?: number;
          id?: never;
          last_hit_at?: string | null;
          model?: string;
          sources_key?: string;
        };
        Relationships: [];
      };
      law_articles: {
        Row: {
          article_no: string;
          article_order: number;
          chapter: string | null;
          content: string;
          content_hash: string;
          embedding: string | null;
          embedding_model: string | null;
          id: number;
          law_code: string;
          law_modified_at: string | null;
          law_name: string;
          part_no: number;
          search_text: string;
          source_url: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          article_no: string;
          article_order: number;
          chapter?: string | null;
          content: string;
          content_hash: string;
          embedding?: string | null;
          embedding_model?: string | null;
          id?: never;
          law_code: string;
          law_modified_at?: string | null;
          law_name: string;
          part_no?: number;
          search_text: string;
          source_url: string;
          updated_at?: string;
        };
        Update: {
          article_no?: string;
          article_order?: number;
          chapter?: string | null;
          content?: string;
          content_hash?: string;
          embedding?: string | null;
          embedding_model?: string | null;
          id?: never;
          law_code?: string;
          law_modified_at?: string | null;
          law_name?: string;
          part_no?: number;
          search_text?: string;
          source_url?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      mol_faqs: {
        Row: {
          answer: string;
          category: string;
          content_hash: string;
          embedding: string | null;
          embedding_model: string | null;
          id: string;
          mol_updated_at: string | null;
          question: string;
          search_text: string;
          source_url: string;
          subcategory: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          answer: string;
          category: string;
          content_hash: string;
          embedding?: string | null;
          embedding_model?: string | null;
          id: string;
          mol_updated_at?: string | null;
          question: string;
          search_text: string;
          source_url: string;
          subcategory?: string | null;
          updated_at?: string;
        };
        Update: {
          answer?: string;
          category?: string;
          content_hash?: string;
          embedding?: string | null;
          embedding_model?: string | null;
          id?: string;
          mol_updated_at?: string | null;
          question?: string;
          search_text?: string;
          source_url?: string;
          subcategory?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      mol_interpretations: {
        Row: {
          body: string;
          content_hash: string;
          doc_no: string;
          embedding: string | null;
          embedding_model: string | null;
          id: string;
          issued_on: string | null;
          issuer: string;
          related_keys: string[];
          search_text: string;
          source_url: string;
          subject: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          content_hash: string;
          doc_no: string;
          embedding?: string | null;
          embedding_model?: string | null;
          id: string;
          issued_on?: string | null;
          issuer: string;
          related_keys?: string[];
          search_text: string;
          source_url: string;
          subject: string;
          updated_at?: string;
        };
        Update: {
          body?: string;
          content_hash?: string;
          doc_no?: string;
          embedding?: string | null;
          embedding_model?: string | null;
          id?: string;
          issued_on?: string | null;
          issuer?: string;
          related_keys?: string[];
          search_text?: string;
          source_url?: string;
          subject?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      sync_runs: {
        Row: {
          deleted: number;
          embedded: number;
          finished_at: string;
          id: number;
          source: string;
          unchanged: number;
          updated: number;
        };
        ComputedFields: never;
        Insert: {
          deleted: number;
          embedded: number;
          finished_at?: string;
          id?: never;
          source: string;
          unchanged: number;
          updated: number;
        };
        Update: {
          deleted?: number;
          embedded?: number;
          finished_at?: string;
          id?: never;
          source?: string;
          unchanged?: number;
          updated?: number;
        };
        Relationships: [];
      };
      usage_events: {
        Row: {
          created_at: string;
          id: number;
          ip_hash: string | null;
          kind: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: never;
          ip_hash?: string | null;
          kind: string;
        };
        Update: {
          created_at?: string;
          id?: never;
          ip_hash?: string | null;
          kind?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      check_rate_limit: {
        Args: {
          p_ip_hash: string;
          p_kind: string;
          p_per_day: number;
          p_per_minute: number;
        };
        Returns: string;
      };
      law_versions: {
        Args: Record<PropertyKey, never>;
        Returns: {
          article_count: number;
          law_code: string;
          law_modified_at: string;
          law_name: string;
        }[];
      };
      match_articles_keyword: {
        Args: { match_count?: number; query_text: string };
        Returns: {
          article_no: string;
          chapter: string;
          content: string;
          law_code: string;
          law_name: string;
          score: number;
          source_url: string;
        }[];
      };
      match_articles_vector: {
        Args: { match_count?: number; query_embedding: string };
        Returns: {
          article_no: string;
          chapter: string;
          content: string;
          law_code: string;
          law_name: string;
          similarity: number;
          source_url: string;
        }[];
      };
      match_faqs_vector: {
        Args: { match_count?: number; query_embedding: string };
        Returns: {
          answer: string;
          id: string;
          mol_updated_at: string;
          question: string;
          similarity: number;
          source_url: string;
          subcategory: string;
        }[];
      };
      match_interps_for_articles: {
        Args: {
          article_keys: string[];
          match_count?: number;
          query_embedding: string;
        };
        Returns: {
          body: string;
          doc_no: string;
          id: string;
          issued_on: string;
          issuer: string;
          related_keys: string[];
          similarity: number;
          source_url: string;
          subject: string;
        }[];
      };
      match_interps_vector: {
        Args: { match_count?: number; query_embedding: string };
        Returns: {
          body: string;
          doc_no: string;
          id: string;
          issued_on: string;
          issuer: string;
          related_keys: string[];
          similarity: number;
          source_url: string;
          subject: string;
        }[];
      };
      reserve_llm_call: { Args: { p_per_day: number }; Returns: boolean };
      use_answer_cache: {
        Args: {
          p_min_similarity: number;
          p_sources_key: string;
          query_embedding: string;
        };
        Returns: {
          answer: string;
          similarity: number;
        }[];
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views']) | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] & DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] & DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const;
