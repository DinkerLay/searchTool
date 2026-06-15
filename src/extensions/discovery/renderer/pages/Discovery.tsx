import type { ReactNode } from 'react'
import { FileText, Search as SearchIcon, Sparkles } from 'lucide-react'

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { SearchTab } from '../tabs/SearchTab'
import { AiSearchTab } from '../tabs/AiSearchTab'
import { FetchTab } from '../tabs/FetchTab'

export type DiscoveryTabValue = 'search' | 'ai-search' | 'fetch'

export function Discovery({
  title = 'Discovery',
  description,
  headerAction,
  activeTab,
  onTabChange,
  toolbar,
  searchContent,
  aiSearchContent,
  fetchContent,
}: {
  title?: string
  description?: string
  headerAction?: ReactNode
  activeTab: DiscoveryTabValue
  onTabChange: (tab: DiscoveryTabValue) => void
  toolbar?: ReactNode
  searchContent: ReactNode
  aiSearchContent: ReactNode
  fetchContent: ReactNode
}) {
  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">{title}</h1>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
        {headerAction}
      </div>

      <Tabs value={activeTab} onValueChange={(value) => onTabChange(value as DiscoveryTabValue)}>
        <TabsList className="grid h-auto w-full max-w-md grid-cols-3">
          <TabsTrigger value="search" className="flex items-center gap-2 py-2">
            <SearchIcon className="h-4 w-4" />
            Search
          </TabsTrigger>
          <TabsTrigger value="ai-search" className="flex items-center gap-2 py-2">
            <Sparkles className="h-4 w-4" />
            AI Search
          </TabsTrigger>
          <TabsTrigger value="fetch" className="flex items-center gap-2 py-2">
            <FileText className="h-4 w-4" />
            Fetch
          </TabsTrigger>
        </TabsList>

        {toolbar && <div className="mt-6">{toolbar}</div>}

        <TabsContent value="search" className="mt-6">
          <SearchTab>{searchContent}</SearchTab>
        </TabsContent>
        <TabsContent value="ai-search" className="mt-6">
          <AiSearchTab>{aiSearchContent}</AiSearchTab>
        </TabsContent>
        <TabsContent value="fetch" className="mt-6">
          <FetchTab>{fetchContent}</FetchTab>
        </TabsContent>
      </Tabs>
    </div>
  )
}
