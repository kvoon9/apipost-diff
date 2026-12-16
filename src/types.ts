export type ApiParam = [key: string, type: string, description: string, required: 0 | 1]

export interface ApiRequest {
  query?: ApiParam[]
  body?: ApiParam[]
  bodyExample?: string[]
  header?: ApiParam[]
  restful?: ApiParam[]
}

export interface ApiEndpoint {
  name: string
  description?: string
  request?: ApiRequest
  responses?: Record<string, ApiParam[]>
}

export interface ApiShared {
  auth: string[]
  envelope: string[]
}

export interface ApiSnapshot {
  source: string
  issueId: string
  shared: ApiShared
  endpoints: Record<string, ApiEndpoint>
}

export interface RawParam {
  key?: string
  field_type?: string
  description?: string
  not_null?: number
  schema?: {
    type?: string
  }
}

export interface RawExample {
  expect?: {
    name?: string
  }
  raw_parameter?: RawParam[]
}

export interface RawRequest {
  query?: {
    parameter?: RawParam[]
  }
  body?: {
    mode?: string
    raw?: string
    raw_parameter?: RawParam[]
  }
  header?: {
    parameter?: RawParam[]
  }
  restful?: {
    parameter?: RawParam[]
  }
}

export interface RawApiItem {
  target_type?: string
  target_id?: string
  url?: string
  name?: string
  method?: string
  description?: string
  request?: RawRequest
  response?: {
    example?: RawExample[]
  }
}

export interface RawTreeItem {
  target_type?: string
  target_id?: string
  url?: string
}

export interface RawTree {
  list?: RawTreeItem[]
}

export interface RawDetails {
  list?: RawApiItem[]
}

export interface ApiEnvelope<Data> {
  code?: number
  msg?: string
  data?: Data
}
