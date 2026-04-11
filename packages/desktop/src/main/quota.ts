interface UsageReport {
  id: string
  modelId: string
  tokensUsed: number
}

export class QuotaManager {
  remaining: number = 0
  used: number = 0
  pendingReports: UsageReport[] = []

  sync(serverQuota: { tokens_remaining: number; tokens_used: number }) {
    this.remaining = serverQuota.tokens_remaining
    this.used = serverQuota.tokens_used
  }

  recordLocal(tokensUsed: number) {
    this.remaining = Math.max(0, this.remaining - tokensUsed)
    this.used += tokensUsed
  }

  hasSufficientQuota(): boolean {
    return this.remaining > 0
  }

  queueUsageReport(report: UsageReport) {
    this.pendingReports.push(report)
  }

  drainPendingReports(): UsageReport[] {
    const reports = [...this.pendingReports]
    this.pendingReports = []
    return reports
  }
}
