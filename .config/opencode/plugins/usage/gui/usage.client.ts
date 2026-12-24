import type { Input, Output, Method } from "../contracts/usage"

export class UsageClient {
  private readonly server: ServerService
  constructor(server: ServerService) {
    this.server = server
  }

  async call<K extends Method>(method: K, input: Input<K>): Promise<Output<K>> {
    const response = await this.server.RpcAsync<
      { output: Output<K> },
      Input<K>
    >("opencode-usage", method, input, { server: "local" })
    if (!response.ok || response.json?.output === undefined)
      throw new Error(
        `My Usage ${method} failed (HTTP ${response.status}). Check server RPC access.`,
      )
    return response.json.output
  }
}
