"use client"

import ReactMarkdown from "react-markdown"

interface Props {
  content: string
}

export function MarkdownRenderer({ content }: Props) {
  return (
    <div className="prose prose-sm dark:prose-invert max-w-none">
      <ReactMarkdown
        components={{
          img: ({ node, ...props }) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              {...props}
              alt={props.alt ?? ""}
              loading="lazy"
              className="max-w-full max-h-96 rounded-md border"
            />
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  )
}
