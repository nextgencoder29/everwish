
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "abuse_events": {
                  Row: {
                    "client_hash": string | null,"created_at": string,"id": string,"kind": string,"tree_id": string | null,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "client_hash"?: string | null,"created_at"?: string,"id"?: string,"kind": string,"tree_id"?: string | null,"user_id"?: string | null
                  }
                  Update: {
                    "client_hash"?: string | null,"created_at"?: string,"id"?: string,"kind"?: string,"tree_id"?: string | null,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "abuse_events_tree_id_fkey"
      columns: ["tree_id"]
isOneToOne: false
      referencedRelation: "trees"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "abuse_events_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"admin_actions": {
                  Row: {
                    "action": string,"actor_id": string | null,"actor_role": Database["public"]['Enums']["user_role"],"created_at": string,"details": NonNullable<Json>,"id": string,"target_id": string,"target_type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"actor_role": Database["public"]['Enums']["user_role"],"created_at"?: string,"details"?: NonNullable<Json>,"id"?: string,"target_id": string,"target_type": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"actor_role"?: Database["public"]['Enums']["user_role"],"created_at"?: string,"details"?: NonNullable<Json>,"id"?: string,"target_id"?: string,"target_type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "admin_actions_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"app_clock": {
                  Row: {
                    "id": boolean,"offset": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: boolean,"offset"?: string,"updated_at"?: string
                  }
                  Update: {
                    "id"?: boolean,"offset"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"backgrounds": {
                  Row: {
                    "created_at": string,"focal_x": number,"focal_y": number,"id": string,"image_path": string,"is_active": boolean,"is_premium": boolean,"name": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"focal_x"?: number,"focal_y"?: number,"id": string,"image_path": string,"is_active"?: boolean,"is_premium"?: boolean,"name": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"focal_x"?: number,"focal_y"?: number,"id"?: string,"image_path"?: string,"is_active"?: boolean,"is_premium"?: boolean,"name"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"content_reports": {
                  Row: {
                    "created_at": string,"details": string | null,"id": string,"reason": Database["public"]['Enums']["report_reason"],"reporter_id": string,"reviewed_at": string | null,"reviewed_by": string | null,"status": Database["public"]['Enums']["report_status"],"updated_at": string,"wish_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"details"?: string | null,"id"?: string,"reason": Database["public"]['Enums']["report_reason"],"reporter_id": string,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: Database["public"]['Enums']["report_status"],"updated_at"?: string,"wish_id": string
                  }
                  Update: {
                    "created_at"?: string,"details"?: string | null,"id"?: string,"reason"?: Database["public"]['Enums']["report_reason"],"reporter_id"?: string,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: Database["public"]['Enums']["report_status"],"updated_at"?: string,"wish_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "content_reports_reporter_id_fkey"
      columns: ["reporter_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "content_reports_reviewed_by_fkey"
      columns: ["reviewed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "content_reports_wish_id_fkey"
      columns: ["wish_id"]
isOneToOne: false
      referencedRelation: "wishes"
      referencedColumns: ["id"]
    }
                  ]
                },"decorations": {
                  Row: {
                    "category": string,"created_at": string,"default_scale": number,"id": string,"image_path": string,"is_active": boolean,"is_premium": boolean,"kind": string,"name": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category": string,"created_at"?: string,"default_scale"?: number,"id": string,"image_path": string,"is_active"?: boolean,"is_premium"?: boolean,"kind"?: string,"name": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "category"?: string,"created_at"?: string,"default_scale"?: number,"id"?: string,"image_path"?: string,"is_active"?: boolean,"is_premium"?: boolean,"kind"?: string,"name"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"fan_stats": {
                  Row: {
                    "created_at": string,"display_name": string,"fan_id": string,"first_wish_at": string,"last_wish_at": string,"tree_id": string,"updated_at": string,"wish_count": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"display_name": string,"fan_id": string,"first_wish_at"?: string,"last_wish_at"?: string,"tree_id": string,"updated_at"?: string,"wish_count"?: number
                  }
                  Update: {
                    "created_at"?: string,"display_name"?: string,"fan_id"?: string,"first_wish_at"?: string,"last_wish_at"?: string,"tree_id"?: string,"updated_at"?: string,"wish_count"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "fan_stats_fan_id_fkey"
      columns: ["fan_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fan_stats_tree_id_fkey"
      columns: ["tree_id"]
isOneToOne: false
      referencedRelation: "trees"
      referencedColumns: ["id"]
    }
                  ]
                },"music_tracks": {
                  Row: {
                    "created_at": string,"duration_sec": number | null,"id": string,"is_active": boolean,"is_premium": boolean,"mp3_path": string,"ogg_path": string | null,"sort_order": number,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"duration_sec"?: number | null,"id": string,"is_active"?: boolean,"is_premium"?: boolean,"mp3_path": string,"ogg_path"?: string | null,"sort_order"?: number,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"duration_sec"?: number | null,"id"?: string,"is_active"?: boolean,"is_premium"?: boolean,"mp3_path"?: string,"ogg_path"?: string | null,"sort_order"?: number,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"notification_emails": {
                  Row: {
                    "attempts": number,"created_at": string,"frequency": Database["public"]['Enums']["email_frequency"],"id": string,"last_error": string | null,"locked_at": string | null,"payload": NonNullable<Json>,"sent_at": string | null,"status": string,"tree_id": string | null,"type": Database["public"]['Enums']["notification_type"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"created_at"?: string,"frequency": Database["public"]['Enums']["email_frequency"],"id"?: string,"last_error"?: string | null,"locked_at"?: string | null,"payload"?: NonNullable<Json>,"sent_at"?: string | null,"status"?: string,"tree_id"?: string | null,"type": Database["public"]['Enums']["notification_type"],"user_id": string
                  }
                  Update: {
                    "attempts"?: number,"created_at"?: string,"frequency"?: Database["public"]['Enums']["email_frequency"],"id"?: string,"last_error"?: string | null,"locked_at"?: string | null,"payload"?: NonNullable<Json>,"sent_at"?: string | null,"status"?: string,"tree_id"?: string | null,"type"?: Database["public"]['Enums']["notification_type"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notification_emails_tree_id_fkey"
      columns: ["tree_id"]
isOneToOne: false
      referencedRelation: "trees"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notification_emails_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"notification_preferences": {
                  Row: {
                    "christmas_email": boolean,"christmas_in_app": boolean,"new_wish_email": Database["public"]['Enums']["email_frequency"],"new_wish_in_app": boolean,"report_updates_in_app": boolean,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "christmas_email"?: boolean,"christmas_in_app"?: boolean,"new_wish_email"?: Database["public"]['Enums']["email_frequency"],"new_wish_in_app"?: boolean,"report_updates_in_app"?: boolean,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "christmas_email"?: boolean,"christmas_in_app"?: boolean,"new_wish_email"?: Database["public"]['Enums']["email_frequency"],"new_wish_in_app"?: boolean,"report_updates_in_app"?: boolean,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notification_preferences_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "created_at": string,"id": string,"payload": NonNullable<Json>,"read_at": string | null,"tree_id": string | null,"type": Database["public"]['Enums']["notification_type"],"user_id": string,"wish_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"payload"?: NonNullable<Json>,"read_at"?: string | null,"tree_id"?: string | null,"type": Database["public"]['Enums']["notification_type"],"user_id": string,"wish_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"payload"?: NonNullable<Json>,"read_at"?: string | null,"tree_id"?: string | null,"type"?: Database["public"]['Enums']["notification_type"],"user_id"?: string,"wish_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_tree_id_fkey"
      columns: ["tree_id"]
isOneToOne: false
      referencedRelation: "trees"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_wish_id_fkey"
      columns: ["wish_id"]
isOneToOne: false
      referencedRelation: "wishes"
      referencedColumns: ["id"]
    }
                  ]
                },"playlist_tracks": {
                  Row: {
                    "playlist_id": string,"position": number,"track_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "playlist_id": string,"position": number,"track_id": string
                  }
                  Update: {
                    "playlist_id"?: string,"position"?: number,"track_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "playlist_tracks_playlist_id_fkey"
      columns: ["playlist_id"]
isOneToOne: false
      referencedRelation: "playlists"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "playlist_tracks_track_id_fkey"
      columns: ["track_id"]
isOneToOne: false
      referencedRelation: "music_tracks"
      referencedColumns: ["id"]
    }
                  ]
                },"playlists": {
                  Row: {
                    "created_at": string,"description": string | null,"id": string,"is_active": boolean,"name": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description"?: string | null,"id": string,"is_active"?: boolean,"name": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"description"?: string | null,"id"?: string,"is_active"?: boolean,"name"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "avatar_url": string | null,"created_at": string,"display_name": string | null,"id": string,"is_anonymous": boolean,"music_preferences": NonNullable<Json>,"role": Database["public"]['Enums']["user_role"],"show_on_leaderboards": boolean,"suspended_at": string | null,"suspended_reason": string | null,"updated_at": string,"username": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_url"?: string | null,"created_at"?: string,"display_name"?: string | null,"id": string,"is_anonymous"?: boolean,"music_preferences"?: NonNullable<Json>,"role"?: Database["public"]['Enums']["user_role"],"show_on_leaderboards"?: boolean,"suspended_at"?: string | null,"suspended_reason"?: string | null,"updated_at"?: string,"username"?: string | null
                  }
                  Update: {
                    "avatar_url"?: string | null,"created_at"?: string,"display_name"?: string | null,"id"?: string,"is_anonymous"?: boolean,"music_preferences"?: NonNullable<Json>,"role"?: Database["public"]['Enums']["user_role"],"show_on_leaderboards"?: boolean,"suspended_at"?: string | null,"suspended_reason"?: string | null,"updated_at"?: string,"username"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"tree_customization_versions": {
                  Row: {
                    "config": NonNullable<Json>,"created_at": string,"tree_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "config": NonNullable<Json>,"created_at"?: string,"tree_id": string,"version": number
                  }
                  Update: {
                    "config"?: NonNullable<Json>,"created_at"?: string,"tree_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "tree_customization_versions_tree_id_fkey"
      columns: ["tree_id"]
isOneToOne: false
      referencedRelation: "trees"
      referencedColumns: ["id"]
    }
                  ]
                },"tree_customizations": {
                  Row: {
                    "background_id": string,"created_at": string,"light_style": string,"lights_enabled": boolean,"music_autoplay": boolean,"music_track_id": string | null,"settings": NonNullable<Json>,"snowfall": boolean,"tree_id": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "background_id"?: string,"created_at"?: string,"light_style"?: string,"lights_enabled"?: boolean,"music_autoplay"?: boolean,"music_track_id"?: string | null,"settings"?: NonNullable<Json>,"snowfall"?: boolean,"tree_id": string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "background_id"?: string,"created_at"?: string,"light_style"?: string,"lights_enabled"?: boolean,"music_autoplay"?: boolean,"music_track_id"?: string | null,"settings"?: NonNullable<Json>,"snowfall"?: boolean,"tree_id"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "tree_customizations_background_id_fkey"
      columns: ["background_id"]
isOneToOne: false
      referencedRelation: "backgrounds"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tree_customizations_music_track_id_fkey"
      columns: ["music_track_id"]
isOneToOne: false
      referencedRelation: "music_tracks"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tree_customizations_tree_id_fkey"
      columns: ["tree_id"]
isOneToOne: true
      referencedRelation: "trees"
      referencedColumns: ["id"]
    }
                  ]
                },"tree_decorations": {
                  Row: {
                    "created_at": string,"decoration_id": string,"id": string,"layer": string,"rotation": number,"scale": number,"tree_id": string,"x": number,"y": number,"z": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"decoration_id": string,"id"?: string,"layer"?: string,"rotation"?: number,"scale"?: number,"tree_id": string,"x": number,"y": number,"z"?: number
                  }
                  Update: {
                    "created_at"?: string,"decoration_id"?: string,"id"?: string,"layer"?: string,"rotation"?: number,"scale"?: number,"tree_id"?: string,"x"?: number,"y"?: number,"z"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "tree_decorations_decoration_id_fkey"
      columns: ["decoration_id"]
isOneToOne: false
      referencedRelation: "decorations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tree_decorations_tree_id_fkey"
      columns: ["tree_id"]
isOneToOne: false
      referencedRelation: "trees"
      referencedColumns: ["id"]
    }
                  ]
                },"tree_drafts": {
                  Row: {
                    "created_at": string,"data": NonNullable<Json>,"step": number,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"data"?: NonNullable<Json>,"step"?: number,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"data"?: NonNullable<Json>,"step"?: number,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tree_drafts_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"tree_templates": {
                  Row: {
                    "category": string,"created_at": string,"geometry": NonNullable<Json>,"id": string,"image_path": string,"is_active": boolean,"is_premium": boolean,"name": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category": string,"created_at"?: string,"geometry"?: NonNullable<Json>,"id": string,"image_path": string,"is_active"?: boolean,"is_premium"?: boolean,"name": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "category"?: string,"created_at"?: string,"geometry"?: NonNullable<Json>,"id"?: string,"image_path"?: string,"is_active"?: boolean,"is_premium"?: boolean,"name"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"trees": {
                  Row: {
                    "accepting_wishes": boolean,"closes_at": string | null,"created_at": string,"creation_request_id": string | null,"id": string,"leaderboard_show_anonymous": boolean,"leaderboard_visibility": Database["public"]['Enums']["leaderboard_visibility"],"owner_id": string,"owner_name": string,"slug": string,"suspended_at": string | null,"suspended_reason": string | null,"template_id": string,"title": string,"updated_at": string,"wish_count": number
                  }
                  ComputedFields: never
                  Insert: {
                    "accepting_wishes"?: boolean,"closes_at"?: string | null,"created_at"?: string,"creation_request_id"?: string | null,"id"?: string,"leaderboard_show_anonymous"?: boolean,"leaderboard_visibility"?: Database["public"]['Enums']["leaderboard_visibility"],"owner_id": string,"owner_name": string,"slug"?: string,"suspended_at"?: string | null,"suspended_reason"?: string | null,"template_id": string,"title": string,"updated_at"?: string,"wish_count"?: number
                  }
                  Update: {
                    "accepting_wishes"?: boolean,"closes_at"?: string | null,"created_at"?: string,"creation_request_id"?: string | null,"id"?: string,"leaderboard_show_anonymous"?: boolean,"leaderboard_visibility"?: Database["public"]['Enums']["leaderboard_visibility"],"owner_id"?: string,"owner_name"?: string,"slug"?: string,"suspended_at"?: string | null,"suspended_reason"?: string | null,"template_id"?: string,"title"?: string,"updated_at"?: string,"wish_count"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "trees_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "trees_template_id_fkey"
      columns: ["template_id"]
isOneToOne: false
      referencedRelation: "tree_templates"
      referencedColumns: ["id"]
    }
                  ]
                },"visitors": {
                  Row: {
                    "first_seen_at": string,"id": string,"last_seen_at": string,"tree_id": string,"user_id": string | null,"visit_count": number,"visitor_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "first_seen_at"?: string,"id"?: string,"last_seen_at"?: string,"tree_id": string,"user_id"?: string | null,"visit_count"?: number,"visitor_hash": string
                  }
                  Update: {
                    "first_seen_at"?: string,"id"?: string,"last_seen_at"?: string,"tree_id"?: string,"user_id"?: string | null,"visit_count"?: number,"visitor_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "visitors_tree_id_fkey"
      columns: ["tree_id"]
isOneToOne: false
      referencedRelation: "trees"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "visitors_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"wish_contents": {
                  Row: {
                    "author_id": string,"created_at": string,"hints": NonNullable<Json>,"message": string,"signature": string | null,"submission_key": string | null,"updated_at": string,"wish_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id": string,"created_at"?: string,"hints"?: NonNullable<Json>,"message": string,"signature"?: string | null,"submission_key"?: string | null,"updated_at"?: string,"wish_id": string
                  }
                  Update: {
                    "author_id"?: string,"created_at"?: string,"hints"?: NonNullable<Json>,"message"?: string,"signature"?: string | null,"submission_key"?: string | null,"updated_at"?: string,"wish_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "wish_contents_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "wish_contents_wish_id_fkey"
      columns: ["wish_id"]
isOneToOne: true
      referencedRelation: "wishes"
      referencedColumns: ["id"]
    }
                  ]
                },"wish_designs": {
                  Row: {
                    "created_at": string,"id": string,"image_path": string,"is_active": boolean,"is_premium": boolean,"name": string,"placeholder": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id": string,"image_path": string,"is_active"?: boolean,"is_premium"?: boolean,"name": string,"placeholder"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"image_path"?: string,"is_active"?: boolean,"is_premium"?: boolean,"name"?: string,"placeholder"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"wish_rate_events": {
                  Row: {
                    "client_hash": string,"created_at": string,"id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "client_hash": string,"created_at"?: string,"id"?: never
                  }
                  Update: {
                    "client_hash"?: string,"created_at"?: string,"id"?: never
                  }
                  Relationships: [
                    
                  ]
                },"wishes": {
                  Row: {
                    "created_at": string,"decoration_id": string,"design_id": string,"display_name": string | null,"id": string,"identity_mode": Database["public"]['Enums']["wish_identity_mode"],"is_public": boolean,"pinned_at": string | null,"position": number,"status": Database["public"]['Enums']["wish_status"],"traits": (string)[],"tree_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"decoration_id": string,"design_id": string,"display_name"?: string | null,"id"?: string,"identity_mode"?: Database["public"]['Enums']["wish_identity_mode"],"is_public"?: boolean,"pinned_at"?: string | null,"position": number,"status"?: Database["public"]['Enums']["wish_status"],"traits"?: (string)[],"tree_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"decoration_id"?: string,"design_id"?: string,"display_name"?: string | null,"id"?: string,"identity_mode"?: Database["public"]['Enums']["wish_identity_mode"],"is_public"?: boolean,"pinned_at"?: string | null,"position"?: number,"status"?: Database["public"]['Enums']["wish_status"],"traits"?: (string)[],"tree_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "wishes_decoration_id_fkey"
      columns: ["decoration_id"]
isOneToOne: false
      referencedRelation: "decorations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "wishes_design_id_fkey"
      columns: ["design_id"]
isOneToOne: false
      referencedRelation: "wish_designs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "wishes_tree_id_fkey"
      columns: ["tree_id"]
isOneToOne: false
      referencedRelation: "trees"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "admin_abuse_by_kind":
{ Args: { "p_days"?: number }; Returns: {
              "events": number,"kind": string,"last_at": string
            }[]
                           },
"admin_abuse_sources":
{ Args: { "p_days"?: number,"p_limit"?: number }; Returns: {
              "events": number,"kinds": (string)[],"last_at": string,"source": string,"trees": number
            }[]
                           },
"admin_abuse_targets":
{ Args: { "p_days"?: number,"p_limit"?: number }; Returns: {
              "events": number,"last_at": string,"owner_username": string,"tree_id": string,"tree_slug": string,"tree_title": string
            }[]
                           },
"admin_daily_activity":
{ Args: { "p_days"?: number }; Returns: {
              "abuse_events": number,"day": string,"new_trees": number,"new_users": number,"new_wishes": number
            }[]
                           },
"admin_delete_tree":
{ Args: { "p_reason"?: string,"p_tree_id": string }; Returns: undefined
                           },
"admin_list_reports":
{ Args: { "p_page"?: number,"p_per_page"?: number,"p_status"?: string }; Returns: {
              "created_at": string,"details": string,"id": string,"owner_username": string,"reason": Database["public"]['Enums']["report_reason"],"reporter_name": string,"reports_on_wish": number,"reviewed_at": string,"reviewer_name": string,"status": Database["public"]['Enums']["report_status"],"total_count": number,"tree_slug": string,"tree_title": string,"wish_created_at": string,"wish_display_name": string,"wish_id": string,"wish_identity": Database["public"]['Enums']["wish_identity_mode"],"wish_message": string,"wish_status": Database["public"]['Enums']["wish_status"]
            }[]
                           },
"admin_list_trees":
{ Args: { "p_page"?: number,"p_per_page"?: number,"p_search"?: string,"p_status"?: string }; Returns: {
              "accepting_wishes": boolean,"created_at": string,"id": string,"leaderboard_visibility": Database["public"]['Enums']["leaderboard_visibility"],"open_reports": number,"owner_email": string,"owner_id": string,"owner_name": string,"owner_username": string,"slug": string,"suspended_at": string,"suspended_reason": string,"title": string,"total_count": number,"wishes": number
            }[]
                           },
"admin_list_users":
{ Args: { "p_page"?: number,"p_per_page"?: number,"p_search"?: string,"p_status"?: string }; Returns: {
              "created_at": string,"display_name": string,"email": string,"id": string,"is_anonymous": boolean,"last_sign_in_at": string,"reported_count": number,"role": Database["public"]['Enums']["user_role"],"suspended_at": string,"suspended_reason": string,"total_count": number,"tree_count": number,"username": string,"wish_count": number
            }[]
                           },
"admin_list_wishes":
{ Args: { "p_filter"?: string,"p_page"?: number,"p_per_page"?: number,"p_search"?: string }; Returns: {
              "author_id": string,"created_at": string,"decoration_id": string,"display_name": string,"id": string,"identity_mode": Database["public"]['Enums']["wish_identity_mode"],"is_unlocked": boolean,"message": string,"open_reports": number,"owner_username": string,"reports": number,"status": Database["public"]['Enums']["wish_status"],"total_count": number,"tree_id": string,"tree_slug": string,"tree_title": string
            }[]
                           },
"admin_overview":
{ Args: Record<PropertyKey, never>; Returns: {
              "abuse_24h": number,"abuse_7d": number,"reports_open": number,"reports_reviewing": number,"staff": number,"trees_closed": number,"trees_new_7d": number,"trees_suspended": number,"trees_total": number,"users_guests": number,"users_new_7d": number,"users_registered": number,"users_suspended": number,"users_total": number,"wishes_24h": number,"wishes_7d": number,"wishes_hidden": number,"wishes_removed": number,"wishes_total": number,"wishes_visible": number
            }[]
                           },
"admin_prepare_user_deletion":
{ Args: { "p_user_id": string }; Returns: undefined
                           },
"admin_recent_actions":
{ Args: { "p_limit"?: number }; Returns: {
              "action": string,"actor_name": string,"actor_role": Database["public"]['Enums']["user_role"],"created_at": string,"details": Json,"id": string,"target_id": string,"target_type": string
            }[]
                           },
"admin_remove_repeated_text":
{ Args: { "p_days"?: number,"p_sample": string }; Returns: number
                           },
"admin_remove_user_wishes":
{ Args: { "p_reason"?: string,"p_user_id": string }; Returns: number
                           },
"admin_resolve_report":
{ Args: { "p_action": string,"p_note"?: string,"p_report_id": string }; Returns: undefined
                           },
"admin_set_tree_accepting":
{ Args: { "p_accepting": boolean,"p_tree_id": string }; Returns: undefined
                           },
"admin_set_tree_suspended":
{ Args: { "p_reason"?: string,"p_suspended": boolean,"p_tree_id": string }; Returns: undefined
                           },
"admin_set_user_role":
{ Args: { "p_role": Database["public"]['Enums']["user_role"],"p_user_id": string }; Returns: undefined
                           },
"admin_set_user_suspended":
{ Args: { "p_reason"?: string,"p_suspended": boolean,"p_user_id": string }; Returns: undefined
                           },
"admin_set_wish_status":
{ Args: { "p_reason"?: string,"p_status": Database["public"]['Enums']["wish_status"],"p_wish_id": string }; Returns: undefined
                           },
"admin_spam_signals":
{ Args: { "p_days"?: number }; Returns: {
              "author_id": string,"author_name": string,"last_at": string,"sample": string,"signal": string,"trees": number,"wishes": number
            }[]
                           },
"app_now":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"check_username":
{ Args: { "p_username": string }; Returns: {
              "available": boolean,"reason": string,"username": string
            }[]
                           },
"claim_notification_emails":
{ Args: { "p_frequency": Database["public"]['Enums']["email_frequency"],"p_limit"?: number }; Returns: {
              "created_at": string,"email": string,"id": string,"owner_username": string,"payload": Json,"recipient_name": string,"tree_slug": string,"tree_title": string,"type": Database["public"]['Enums']["notification_type"]
            }[]
                           },
"close_reports":
{ Args: { "p_outcome": string,"p_status": Database["public"]['Enums']["report_status"],"p_wish_id": string }; Returns: number
                           },
"complete_notification_emails":
{ Args: { "p_error"?: string,"p_ids": (string)[],"p_ok": boolean }; Returns: undefined
                           },
"delete_my_wish":
{ Args: { "p_wish_id": string }; Returns: undefined
                           },
"delete_notification":
{ Args: { "p_id": string }; Returns: undefined
                           },
"generate_slug":
{ Args: { "len"?: number }; Returns: string
                           },
"get_leaderboard":
{ Args: { "p_limit"?: number,"p_slug": string }; Returns: {
              "contributors": number,"display_name": string,"is_anonymous": boolean,"is_me": boolean,"rank": number,"wish_count": number
            }[]
                           },
"get_my_notifications":
{ Args: { "p_before"?: string,"p_limit"?: number,"p_unread_only"?: boolean }; Returns: {
              "created_at": string,"id": string,"owner_username": string,"payload": Json,"read_at": string,"tree_slug": string,"tree_title": string,"type": Database["public"]['Enums']["notification_type"]
            }[]
                           },
"get_my_wishes":
{ Args: Record<PropertyKey, never>; Returns: {
              "created_at": string,"decoration_id": string,"design_id": string,"identity_mode": Database["public"]['Enums']["wish_identity_mode"],"message": string,"owner_name": string,"reveal_at": string,"status": Database["public"]['Enums']["wish_status"],"tree_slug": string,"tree_title": string,"wish_id": string
            }[]
                           },
"get_notification_preferences":
{ Args: Record<PropertyKey, never>; Returns: {
              "christmas_email": boolean,"christmas_in_app": boolean,"has_email": boolean,"new_wish_email": Database["public"]['Enums']["email_frequency"],"new_wish_in_app": boolean,"report_updates_in_app": boolean
            }[]
                           },
"get_owner_wish_summary":
{ Args: { "p_slug": string }; Returns: {
              "anonymous": number,"hidden": number,"is_reveal_day": boolean,"next_reveal_at": string,"opened": number,"pinned": number,"sealed": number,"server_now": string,"signed": number,"total": number,"visible": number
            }[]
                           },
"get_owner_wishes":
{ Args: { "p_filter"?: string,"p_page"?: number,"p_per_page"?: number,"p_search"?: string,"p_slug": string,"p_sort"?: string }; Returns: {
              "created_at": string,"decoration_id": string,"design_id": string,"display_name": string,"id": string,"identity_mode": Database["public"]['Enums']["wish_identity_mode"],"is_pinned": boolean,"is_public": boolean,"is_unlocked": boolean,"message": string,"signature": string,"status": Database["public"]['Enums']["wish_status"],"total_count": number,"unlock_at": string
            }[]
                           },
"get_public_tree":
{ Args: { "p_slug": string }; Returns: {
              "background_id": string,"closes_at": string,"config": Json,"created_at": string,"id": string,"is_open": boolean,"is_owner": boolean,"is_reveal_day": boolean,"is_suspended": boolean,"leaderboard_show_anonymous": boolean,"leaderboard_visibility": Database["public"]['Enums']["leaderboard_visibility"],"lights_enabled": boolean,"music_autoplay": boolean,"music_track_id": string,"next_reveal_at": string,"opened_count": number,"owner_name": string,"owner_username": string,"sealed_count": number,"server_now": string,"settings": Json,"slug": string,"template_id": string,"title": string,"total_pages": number,"wish_count": number
            }[]
                           },
"get_top_fans":
{ Args: { "p_limit"?: number,"p_slug": string }; Returns: {
              "display_name": string,"rank": number,"wish_count": number
            }[]
                           },
"get_tree_customization":
{ Args: { "p_slug": string }; Returns: {
              "config": Json,"owner_name": string,"slug": string,"title": string,"tree_id": string,"updated_at": string,"version": number
            }[]
                           },
"get_tree_customization_history":
{ Args: { "p_slug": string }; Returns: {
              "decoration_count": number,"saved_at": string,"template_id": string,"version": number
            }[]
                           },
"get_tree_customization_version":
{ Args: { "p_slug": string,"p_version": number }; Returns: Json
                           },
"get_tree_ornaments":
{ Args: { "p_limit"?: number,"p_slug": string }; Returns: {
              "decoration_id": string,"id": string,"is_mine": boolean,"is_pinned": boolean,"is_public": boolean,"is_unlocked": boolean,"ord": number,"unlock_at": string
            }[]
                           },
"get_tree_stats":
{ Args: { "p_slug": string }; Returns: {
              "fan_count": number,"hidden_count": number,"total_visits": number,"unique_visitors": number,"wish_count": number
            }[]
                           },
"get_tree_trait_counts":
{ Args: { "p_slug": string }; Returns: {
              "trait": string,"wish_count": number
            }[]
                           },
"get_tree_wishes":
{ Args: { "p_page"?: number,"p_slug": string }; Returns: {
              "created_at": string,"decoration_id": string,"design_id": string,"display_name": string,"id": string,"identity_mode": Database["public"]['Enums']["wish_identity_mode"],"is_mine": boolean,"is_pinned": boolean,"is_public": boolean,"is_unlocked": boolean,"page": number,"slot": number,"traits": (string)[],"unlock_at": string
            }[]
                           },
"get_unread_notification_count":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_guest":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_point_list":
{ Args: { "max_len": number,"min_len": number,"p": Json }; Returns: boolean
                           },
"is_reserved_username":
{ Args: { "p_username": string }; Returns: boolean
                           },
"is_reveal_day":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_staff":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_valid_music_preferences":
{ Args: { "p": Json }; Returns: boolean
                           },
"is_valid_tree_geometry":
{ Args: { "g": Json }; Returns: boolean
                           },
"is_wish_author":
{ Args: { "p_wish_id": string }; Returns: boolean
                           },
"log_abuse_event":
{ Args: { "p_client_hash"?: string,"p_kind": string,"p_slug"?: string,"p_user_id"?: string }; Returns: undefined
                           },
"log_admin_action":
{ Args: { "p_action": string,"p_details"?: Json,"p_id": string,"p_role": Database["public"]['Enums']["user_role"],"p_type": string }; Returns: undefined
                           },
"mark_notification_unread":
{ Args: { "p_id": string }; Returns: undefined
                           },
"mark_notifications_read":
{ Args: { "p_ids"?: (string)[] }; Returns: number
                           },
"next_reveal_at":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"normalize_wish_text":
{ Args: { "p_text": string }; Returns: string
                           },
"owned_tree_id":
{ Args: { "p_slug": string }; Returns: string
                           },
"owned_wish":
{ Args: { "p_wish_id": string }; Returns: {
              "created_at": string,
"decoration_id": string,
"design_id": string,
"display_name": string | null,
"id": string,
"identity_mode": Database["public"]['Enums']["wish_identity_mode"],
"is_public": boolean,
"pinned_at": string | null,
"position": number,
"status": Database["public"]['Enums']["wish_status"],
"traits": (string)[],
"tree_id": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "wishes"
        isOneToOne: true
        isSetofReturn: false
      } },
"owner_delete_wish":
{ Args: { "p_wish_id": string }; Returns: undefined
                           },
"point_in_area":
{ Args: { "area": Json,"px": number,"py": number,"tolerance"?: number }; Returns: boolean
                           },
"public_wish_order":
{ Args: { "p_tree_id": string }; Returns: {
              "ord": number,"wish_id": string
            }[]
                           },
"publish_tree":
{ Args: { "p_background_id": string,"p_display_name": string,"p_lights_enabled": boolean,"p_music_track_id": string,"p_owner_name": string,"p_request_id": string,"p_starter_decorations": (string)[],"p_template_id": string,"p_title": string,"p_username": string }; Returns: {
              "created": boolean,"slug": string,"tree_id": string
            }[]
                           },
"queue_christmas_notifications":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"read_wish":
{ Args: { "p_wish_id": string }; Returns: {
              "can_read": boolean,"created_at": string,"decoration_id": string,"design_id": string,"display_name": string,"hints": Json,"identity_mode": Database["public"]['Enums']["wish_identity_mode"],"is_mine": boolean,"locked_reason": string,"message": string,"reveal_at": string,"signature": string,"wish_id": string
            }[]
                           },
"record_visit":
{ Args: { "p_slug": string,"p_visitor_key": string }; Returns: undefined
                           },
"report_wish":
{ Args: { "p_details"?: string,"p_reason": Database["public"]['Enums']["report_reason"],"p_wish_id": string }; Returns: string
                           },
"require_staff":
{ Args: { "p_min"?: string }; Returns: Database["public"]['Enums']["user_role"]
                           },
"resolve_public_tree":
{ Args: { "p_slug"?: string,"p_username": string }; Returns: {
              "slug": string,"username": string
            }[]
                           },
"reveal_day_start":
{ Args: { "p_year": number }; Returns: string
                           },
"save_tree_customization":
{ Args: { "p_config": Json,"p_expected_version": number,"p_slug": string }; Returns: {
              "updated_at": string,"version": number
            }[]
                           },
"set_notification_preferences":
{ Args: { "p_christmas_email": boolean,"p_christmas_in_app": boolean,"p_new_wish_email": Database["public"]['Enums']["email_frequency"],"p_new_wish_in_app": boolean,"p_report_updates_in_app": boolean }; Returns: undefined
                           },
"set_tree_accepting_wishes":
{ Args: { "p_accepting": boolean,"p_slug": string }; Returns: boolean
                           },
"set_tree_leaderboard":
{ Args: { "p_show_anonymous": boolean,"p_slug": string,"p_visibility": Database["public"]['Enums']["leaderboard_visibility"] }; Returns: undefined
                           },
"set_wish_pinned":
{ Args: { "p_pinned": boolean,"p_wish_id": string }; Returns: undefined
                           },
"set_wish_status":
{ Args: { "p_status": Database["public"]['Enums']["wish_status"],"p_wish_id": string }; Returns: undefined
                           },
"staff_role":
{ Args: Record<PropertyKey, never>; Returns: Database["public"]['Enums']["user_role"]
                           },
"submit_wish":
{ Args: { "p_author_id": string,"p_client_hash"?: string,"p_decoration_id": string,"p_design_id": string,"p_hints"?: Json,"p_identity_mode"?: Database["public"]['Enums']["wish_identity_mode"],"p_is_public"?: boolean,"p_message": string,"p_signature"?: string,"p_slug": string,"p_submission_key"?: string,"p_traits"?: (string)[] }; Returns: {
              "page": number,"replayed": boolean,"wish_count": number,"wish_id": string,"wish_number": number
            }[]
                           },
"tree_config":
{ Args: { "p_tree_id": string }; Returns: Json
                           },
"tree_is_viewable":
{ Args: { "p_owner": string,"p_suspended_at": string }; Returns: boolean
                           },
"visible_wish_count":
{ Args: { "p_tree_id": string }; Returns: number
                           },
"wish_is_unlocked":
{ Args: { "p_written": string }; Returns: boolean
                           },
"wish_spam_reason":
{ Args: { "p_message": string }; Returns: string
                           },
"wish_unlock_at":
{ Args: { "p_written": string }; Returns: string
                           },
"wishes_per_page":
{ Args: Record<PropertyKey, never>; Returns: number
                           }
          }
          Enums: {
            "email_frequency": "off"|"instant"|"daily","leaderboard_visibility": "public"|"owner"|"hidden","notification_type": "new_wish"|"tree_revealed"|"report_update"|"system","report_reason": "spam"|"harassment"|"hate"|"sexual"|"self_harm"|"personal_info"|"other","report_status": "open"|"reviewing"|"actioned"|"dismissed","user_role": "user"|"moderator"|"admin","wish_identity_mode": "signed"|"secret"|"guess","wish_status": "visible"|"hidden"|"removed"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "email_frequency": ["off", "instant", "daily"],"leaderboard_visibility": ["public", "owner", "hidden"],"notification_type": ["new_wish", "tree_revealed", "report_update", "system"],"report_reason": ["spam", "harassment", "hate", "sexual", "self_harm", "personal_info", "other"],"report_status": ["open", "reviewing", "actioned", "dismissed"],"user_role": ["user", "moderator", "admin"],"wish_identity_mode": ["signed", "secret", "guess"],"wish_status": ["visible", "hidden", "removed"]
          }
        }
} as const
