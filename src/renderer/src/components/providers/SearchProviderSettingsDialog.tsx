import { useEffect, useState } from 'react'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import type { Provider } from '@/types/electron'

interface SearchProviderSettingsDialogProps {
  open: boolean
  provider: Provider | null
  onOpenChange: (open: boolean) => void
  onSave: (providerId: string, updates: Partial<Provider>) => Promise<void>
}

const SEARCH_ACTIONS = ['search', 'news', 'image'] as const

export function SearchProviderSettingsDialog({
  open,
  provider,
  onOpenChange,
  onSave,
}: SearchProviderSettingsDialogProps) {
  const [defaultLang, setDefaultLang] = useState('')
  const [defaultRegion, setDefaultRegion] = useState('')
  const [timeoutMs, setTimeoutMs] = useState('')
  const [cacheTtlMs, setCacheTtlMs] = useState('')
  const [proxyMode, setProxyMode] = useState<'system' | 'none'>('system')
  const [viewModeEnabled, setViewModeEnabled] = useState(true)
  const [supportedActions, setSupportedActions] = useState<string[]>(['search'])
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    const config = provider?.searchConfig
    setDefaultLang(config?.defaultLang || '')
    setDefaultRegion(config?.defaultRegion || '')
    setTimeoutMs(config?.timeoutMs ? String(config.timeoutMs) : '')
    setCacheTtlMs(config?.cacheTtlMs ? String(config.cacheTtlMs) : '')
    setProxyMode(config?.proxyMode || 'system')
    setViewModeEnabled(config?.viewModeEnabled !== false)
    setSupportedActions(config?.supportedActions || ['search'])
  }, [provider])

  const toggleAction = (action: string, checked: boolean) => {
    setSupportedActions(current => {
      const next = checked ? Array.from(new Set([...current, action])) : current.filter(item => item !== action)
      return next.length ? next : ['search']
    })
  }

  const handleSave = async () => {
    if (!provider?.searchConfig?.engine) return
    setIsSaving(true)
    try {
      await onSave(provider.id, {
        searchConfig: {
          ...provider.searchConfig,
          defaultLang: defaultLang.trim() || undefined,
          defaultRegion: defaultRegion.trim() || undefined,
          timeoutMs: timeoutMs ? Math.max(Number(timeoutMs), 1000) : undefined,
          cacheTtlMs: cacheTtlMs ? Math.max(Number(cacheTtlMs), 0) : undefined,
          proxyMode,
          viewModeEnabled,
          supportedActions: supportedActions as Provider['searchConfig']['supportedActions'],
        },
      })
      onOpenChange(false)
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>搜索供应商配置</DialogTitle>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>语言</Label>
              <Input value={defaultLang} onChange={event => setDefaultLang(event.target.value)} placeholder="zh-CN / en-US" />
            </div>
            <div className="space-y-2">
              <Label>地区</Label>
              <Input value={defaultRegion} onChange={event => setDefaultRegion(event.target.value)} placeholder="cn / us / hk" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>超时毫秒</Label>
              <Input type="number" min={1000} value={timeoutMs} onChange={event => setTimeoutMs(event.target.value)} placeholder="30000" />
            </div>
            <div className="space-y-2">
              <Label>缓存毫秒</Label>
              <Input type="number" min={0} value={cacheTtlMs} onChange={event => setCacheTtlMs(event.target.value)} placeholder="300000" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>网络代理</Label>
              <select
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={proxyMode}
                onChange={event => setProxyMode(event.target.value as 'system' | 'none')}
              >
                <option value="system">系统代理</option>
                <option value="none">直连</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label>后端浏览器 View</Label>
              <div className="flex h-10 items-center justify-between rounded-md border border-input px-3">
                <span className="text-sm text-muted-foreground">记录运行状态</span>
                <Switch checked={viewModeEnabled} onCheckedChange={setViewModeEnabled} />
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <Label>搜索类型</Label>
            <div className="grid grid-cols-3 gap-2">
              {SEARCH_ACTIONS.map(action => (
                <label key={action} className="flex items-center justify-between rounded-md border border-input px-3 py-2 text-sm">
                  <span>{action}</span>
                  <Switch checked={supportedActions.includes(action)} onCheckedChange={checked => toggleAction(action, checked)} />
                </label>
              ))}
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>取消</Button>
          <Button onClick={handleSave} disabled={isSaving || !provider}>保存</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default SearchProviderSettingsDialog
