import { Tab } from '@headlessui/react'
import clsx from 'clsx'
import ProjectsPanel from './ProjectsPanel'
import MilestonesPanel from './MilestonesPanel'
import DatesPanel from './DatesPanel'
import SquadsPanel from './SquadsPanel'

const tabs = ['Projects', 'Milestones', 'Dates', 'Squads']

export default function Settings() {
  return (
    <div className="h-full flex flex-col p-6">
      <h2 className="text-2xl font-semibold text-gray-900 mb-6" data-testid="settings-heading">Settings</h2>
      
      <Tab.Group>
        <Tab.List className="flex space-x-1 rounded-xl bg-gray-100 p-1 max-w-2xl">
          {tabs.map((tab) => (
            <Tab
              key={tab}
              data-testid={tab === 'Dates' ? 'settings-dates-tab' : undefined}
              className={({ selected }) =>
                clsx(
                  'w-full rounded-lg py-2.5 text-sm font-medium leading-5',
                  'ring-white ring-opacity-60 ring-offset-2 ring-offset-primary-400 focus:outline-none focus:ring-2',
                  selected
                    ? 'bg-white text-primary-700 shadow'
                    : 'text-gray-600 hover:bg-white/[0.5] hover:text-gray-800'
                )
              }
            >
              {tab}
            </Tab>
          ))}
        </Tab.List>
        <Tab.Panels className="mt-6 flex-1 overflow-hidden">
          <Tab.Panel className="h-full">
            <ProjectsPanel />
          </Tab.Panel>
          <Tab.Panel className="h-full">
            <MilestonesPanel />
          </Tab.Panel>
          <Tab.Panel className="h-full">
            <DatesPanel />
          </Tab.Panel>
          <Tab.Panel className="h-full">
            <SquadsPanel />
          </Tab.Panel>
        </Tab.Panels>
      </Tab.Group>
    </div>
  )
}
