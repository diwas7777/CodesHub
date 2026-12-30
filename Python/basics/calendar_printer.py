# Print a whole year's calendar. Named calendar_printer.py (not calendar.py)
# so that `import calendar` loads the standard library module, not this file.
import calendar

year = int(input('Enter Year: '))
print(calendar.calendar(year, w=2, l=1, c=8, m=4))
