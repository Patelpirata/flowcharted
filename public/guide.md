# How to use Flowcharted

Draw a flow chart, and it saves itself as you work.

## Make your first chart

1. In the opening box, choose **Blank chart**. To look around a finished one first, choose **Example**.
2. Click the chart's name in its tab and type your own.
3. In the toolbox at the right, choose **Start/End**, type a name and press Enter.
4. Hold Ctrl and press the down arrow. This adds a step below, already connected. Press Enter, type its name, and press Enter again.
5. Repeat until the chart is done. To share it, choose **File**, **Export**.

If you make a mistake, choose **Undo**.

## Add and edit boxes

There are four shapes:

- **Step:** something that happens.
- **Decision:** a question, with a line for each answer.
- **Start/End:** where the chart begins or finishes.
- **Group:** a frame around related boxes.

Click a box to select it. The panel under the toolbox then changes its name, detail, shape, line style and color.

- **Move a box:** drag it.
- **Resize a box:** select it, then drag its bottom right corner.
- **Delete a box:** select it and press Delete. Its lines go with it.

## Connect boxes

1. Select the box the line starts from.
2. Choose **Connect to…** in the panel.
3. Click the box the line goes to.

The new line is selected, so you can type a **Label** in the panel, such as Yes or No. To change a line later, click it. You can put arrows at one end, both or neither, send the line around the left or right, or **Reverse** it.

## Work with several boxes

- **Pick boxes one by one:** hold Ctrl and click each.
- **Pick an area:** hold Shift and drag around the boxes.
- **Change them together:** move, color, duplicate or delete them as you would one box.
- **Group them:** choose **Group** in the toolbox. Moving the group moves everything in it.
- **Add to a group:** drag a box into it. Drag it out to remove it.
- **Ungroup:** select the group and choose **Ungroup**. The boxes stay.

You can copy boxes and paste them into another tab.

## Arrange and move around

- **Tidy up** arranges the whole chart for you. **Undo** brings the old layout back.
- **Fit** shows the whole chart. The buttons beside it zoom.
- Drag the background, or scroll, to move around.
- Boxes line up on a grid. To place them freely, turn off **Snap to grid** in **Settings**.

## Save, open and restore charts

Every change saves by itself, and the top right corner says **Saved**.

- **Open a chart:** choose **File**, **Open**. Each chart opens in its own tab, and closing a tab does not delete the chart.
- **Make a copy:** choose **File**, **Save as**.
- **Delete a chart:** choose **File**, **Open**, then **Delete** beside its name.
- **Restore a chart:** open **Trash** at the bottom of the same box, then choose **Restore**.
- **Back up everything:** choose **Back up all charts** in the same box. To bring the charts back, import that file.

With Docker, anyone who can open the address sees and can change the same charts. The desktop app keeps its charts on that computer.

## Export and print

Choose **File**, **Export**, then a format:

- **PDF:** one page to print or share.
- **PNG:** a picture for chat and slides.
- **SVG:** a picture that stays sharp at any size.
- **JSON:** the chart itself, to import into Flowcharted later.

To print, choose **File**, **Print**.

## Import a file or CSV

Choose **File**, **Import** and pick a Flowcharted `.json` file or a `.csv` table. An import always makes a new chart, so it never replaces one you have.

In a CSV, each row becomes a box, and the Parent column says which box it follows:

```
Name,Detail,Parent
Dana,Director,
Sam,Manager,Dana
Lee,Analyst,Sam
```

The first row must hold the column names. Title or Department works in place of Detail, and Manager in place of Parent. If two rows share a name, add an ID column and use the IDs under Parent.

## Shortcuts

On a Mac, use Cmd in place of Ctrl.

| Press | To |
| --- | --- |
| 1, 2, 3 | Add a step, decision or start/end at the pointer, or change the selected boxes |
| / | Open or close Help |
| Double-click a box or line | Edit its text |
| Enter | Edit the selected box or line |
| Ctrl and click | Select or deselect individual boxes |
| Shift and click | Select all boxes within the area between two boxes |
| Shift and drag | Select every box inside an area |
| Ctrl A | Select all boxes |
| Ctrl G, Ctrl Shift G | Group or ungroup the selected boxes |
| Ctrl C, Ctrl X, Ctrl V | Copy, cut and paste boxes, here or in another tab |
| Ctrl D | Duplicate the selected boxes |
| C | Cycle the color of the selected boxes or line |
| D | Cycle the line style of the selected boxes or line |
| Arrow keys | Move the selected boxes. Add Shift to move them further |
| Ctrl and arrow keys | Add a connected step in that direction |
| Delete | Remove what is selected |
| Escape | Leave the side panel, or select nothing |
| Ctrl Z, Ctrl Y | Undo, redo |
| Ctrl S, Ctrl P | Save, print |
| Drag the background | Move around the chart |
| Ctrl and scroll, or pinch | Zoom |
