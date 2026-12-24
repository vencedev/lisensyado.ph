"use client";

import { useMemo, useState, type KeyboardEvent } from "react";
import { PHILIPPINE_SCHOOL_SUGGESTIONS } from "@/lib/philippine-school-suggestions";

const MAX_SCHOOL_SUGGESTIONS = 6;

type SchoolNameInputProps = {
  id: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  placeholder?: string;
  describedBy?: string;
  className?: string;
};

export function SchoolNameInput({
  id,
  name,
  value,
  defaultValue,
  onValueChange,
  required,
  minLength,
  maxLength,
  placeholder,
  describedBy,
  className,
}: SchoolNameInputProps) {
  const [uncontrolledValue, setUncontrolledValue] = useState(defaultValue ?? "");
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const inputValue = value ?? uncontrolledValue;
  const listboxId = `${id}-suggestions`;
  const matches = useMemo(() => {
    const query = inputValue.trim().toLowerCase();
    if (query.length < 2) return [];
    return PHILIPPINE_SCHOOL_SUGGESTIONS.filter((school) =>
      school.toLowerCase().includes(query),
    ).slice(0, MAX_SCHOOL_SUGGESTIONS);
  }, [inputValue]);
  const isExpanded = isOpen && matches.length > 0;

  function updateValue(nextValue: string) {
    if (value === undefined) setUncontrolledValue(nextValue);
    onValueChange?.(nextValue);
    setActiveIndex(-1);
    setIsOpen(true);
  }

  function selectSuggestion(school: string) {
    updateValue(school);
    setIsOpen(false);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" && matches.length > 0) {
      event.preventDefault();
      setIsOpen(true);
      setActiveIndex((index) =>
        index >= matches.length - 1 ? 0 : index + 1,
      );
    } else if (event.key === "ArrowUp" && matches.length > 0) {
      event.preventDefault();
      setIsOpen(true);
      setActiveIndex((index) =>
        index <= 0 ? matches.length - 1 : index - 1,
      );
    } else if (
      event.key === "Enter" &&
      isExpanded &&
      activeIndex >= 0 &&
      matches[activeIndex]
    ) {
      event.preventDefault();
      selectSuggestion(matches[activeIndex]);
    } else if (event.key === "Escape") {
      setIsOpen(false);
      setActiveIndex(-1);
    }
  }

  return (
    <div className="relative mt-1.5">
      <input
        id={id}
        name={name}
        type="text"
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={isExpanded}
        aria-controls={isExpanded ? listboxId : undefined}
        aria-activedescendant={
          isExpanded && activeIndex >= 0
            ? `${listboxId}-option-${activeIndex}`
            : undefined
        }
        aria-describedby={describedBy}
        required={required}
        minLength={minLength}
        maxLength={maxLength}
        value={inputValue}
        onChange={(event) => updateValue(event.target.value)}
        onFocus={() => setIsOpen(true)}
        onBlur={() => setIsOpen(false)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        className={className}
      />
      {isExpanded && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label="School suggestions"
          className="absolute inset-x-0 top-full z-30 mt-1 max-h-60 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 shadow-lg"
        >
          {matches.map((school, index) => (
            <li
              key={school}
              id={`${listboxId}-option-${index}`}
              role="option"
              aria-selected={activeIndex === index}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => selectSuggestion(school)}
              className={`cursor-pointer rounded-lg px-3 py-2 text-left text-sm text-ink ${
                activeIndex === index
                  ? "bg-[var(--bg-surface-soft)]"
                  : "hover:bg-[var(--bg-surface-soft)]"
              }`}
            >
              {school}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
